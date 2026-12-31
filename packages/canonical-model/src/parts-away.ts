/**
 * PARTS-1, TRIAL (not shipped: `docs/execution/packets/PARTS-1-design.md`).
 *
 * Which boxes and choices a company put away with a part, and the one function
 * that says what the design is without them. The design holds them by their IDs,
 * worked out when the part was put away (`EnginePart.boxes`, `.choices`), so
 * nobody who compiles or reads a release asks the parts of today.
 *
 * `designInUse` is THE statement: the compiler lowers it, whoever reads a stored
 * release compares with it, Customize offers from it and the check of a set-up
 * walks it. The design itself stays whole, and so does the storage.
 *
 * As `role-reads.ts` does it, the whole design is walked, and each place that
 * names something that goes is looked up in a closed list. A place that is not
 * there still needs it: the part is not put away, and that place is named.
 */
import { layoutDigest } from './layout.js';

type Row = Readonly<Record<string, unknown>>;

export interface PartAway {
  readonly partId: string;
  readonly label: string;
  readonly boxes: readonly {
    readonly fieldId: string;
    readonly entityId: string;
    readonly fill?: string | undefined;
  }[];
  readonly choices: readonly {
    readonly fieldId: string;
    readonly optionId: string;
  }[];
}
export const partsAwayOf = (design: unknown): readonly PartAway[] =>
  (design as { readonly partsAway?: readonly PartAway[] } | null)?.partsAway ??
  [];

/** Where a box or a choice may be named, and what goes with it: the row the
 * path stops at. `$` marks that row. */
const GOES: readonly RegExp[] = [
  /^(fields\[\])\.fieldId$/u,
  /^(fields\[\]\.fieldType\.options\[\])\.optionId$/u,
  /^(queries\[\]\.selections\[\])\.field\.targetId$/u,
  // A read that finds a record by it alone goes whole, and what asks that read is
  // looked at in its turn (`asUsed`).
  /^(queries\[\])\.resolveMatchKeys\[\]\.field\.targetId$/u,
  /^(surfaces\[\]\.list\.columns\[\])\.field$/u,
  // A saved list that is narrowed by it goes whole: never one row too many.
  /^(surfaces\[\]\.list\.views\[\])\.(?:filters|before|linked)\[\]\.(?:field|values?(?:\[\])?)$/u,
  /^(surfaces\[\]\.form\.fields\[\])\.fieldId$/u,
  /^(surfaces\[\]\.form\.omit\[\])$/u,
  /^(surfaces\[\]\.composition\.fields\[\])\.field$/u,
  /^(surfaces\[\]\.composition\.children\[\]\.columns\[\])\.field$/u,
  /^(surfaces\[\]\.documentEditor\.(?:header|line)Fields\[\])\.fieldId$/u,
  /^(surfaces\[\]\.documentEditor\.(?:header|line)Fields\[\]\.reference\.detailFieldIds\[\])$/u,
  /^(catalogPricing\.item\.detailFieldIds\[\])$/u,
  /^(recordCopies\[\]\.along\[\])$/u,
  // An arrangement keeps its place in the design, and finds it again; what only
  // showed for an answer that is not asked any more always shows.
  /^(surfaces\[\]\.layouts\[\]\.body\.sections\[\]\.fields\[\])\.(?:id|binding)$/u,
  /^(surfaces\[\]\.layouts\[\]\.body\.showWhen\[\])\./u,
  // A program that asks for it is told that it is not there.
  /^((?:dateTimeFields|logicalFields|createOnlyFields)\[\])\.fieldId$/u,
];

export interface StillNamed {
  readonly id: string;
  readonly path: string;
  /** What an owner calls the row it stands in. */
  readonly where: string;
}
const isObject = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const NONE: ReadonlySet<string> = new Set();

function walked(design: Row, ids: ReadonlySet<string>) {
  const still: StillNamed[] = [];
  const GONE = Symbol('gone');
  /** Undefined: untouched. Otherwise the depth that goes, as the path so far. */
  const goes = (path: string, id: string, where: string): string | null => {
    for (const one of GOES) {
      const found = one.exec(path);
      if (found) return found[1]!;
    }
    still.push({ id, path, where });
    return null;
  };
  let gone: string | null = null;
  const walk = (value: unknown, path: string, where: string): unknown => {
    if (typeof value === 'string') {
      if (ids.has(value) && path !== 'queries[].queryId')
        gone = goes(path, value, where);
      return gone === path ? ((gone = null), GONE) : value;
    }
    if (Array.isArray(value)) {
      let same = true;
      const out: unknown[] = [];
      for (const entry of value) {
        const kept = walk(entry, `${path}[]`, where);
        if (gone !== null) return value;
        // The storage plan names each read of a type: one that goes is retired,
        // as the page or the act of a part is, and nobody can ask it.
        if (kept === GONE && path === 'queries') {
          const { resolveMatchKeys, ...rest } = entry as Row;
          out.push({
            ...(walk(rest, 'queries[]', where) as Row),
            ...(resolveMatchKeys !== undefined && { resolveMatchKeys }),
            lifecycle: 'retired',
          });
        } else if (kept !== GONE) out.push(kept);
        if (kept !== entry) same = false;
      }
      return same ? value : out;
    }
    if (!isObject(value)) return value;
    // What the design itself retired is read by nobody.
    if (value.lifecycle === 'retired' && !path.startsWith('fields'))
      return value;
    const named = typeof value.label === 'string' ? value.label : where;
    let same = true;
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      if (ids.has(key)) still.push({ id: key, path: `${path}.{key}`, where });
      const at = path ? `${path}.${key}` : key;
      // The statement itself, and what is only told about the past.
      const kept =
        at === 'partsAway' || at === 'impactAnalyses'
          ? entry
          : walk(entry, at, named);
      if (gone !== null) return gone === path ? ((gone = null), GONE) : value;
      if (kept !== GONE) out[key] = kept;
      if (kept !== entry) same = false;
    }
    return same ? value : out;
  };
  return { design: walk(design, '', '') as Row, still };
}

/** Every ID that goes: boxes, choices, and the choices of a box that goes. */
const idsOf = (design: unknown): ReadonlySet<string> => {
  const away = partsAwayOf(design);
  return away.length
    ? new Set(
        away.flatMap(({ boxes, choices }) => [
          ...boxes.map(({ fieldId }) => fieldId),
          ...choices.map(({ optionId }) => optionId),
        ]),
      )
    : NONE;
};

const queriesOf = (design: Row): string[] =>
  (design.queries as readonly Row[]).flatMap(({ queryId, lifecycle }) =>
    lifecycle === 'retired' ? [] : [String(queryId)],
  );
/** Each arrangement that lost a box carries its own digest again. */
const digested = (surface: Row): Row =>
  Array.isArray(surface.layouts)
    ? {
        ...surface,
        layouts: (surface.layouts as readonly Row[]).map((one) => ({
          ...one,
          resultLayoutDigest: layoutDigest(one.body),
        })),
      }
    : surface;
const known = new WeakMap<object, ReturnType<typeof walked>>();
const asUsed = (design: object) => {
  let found = known.get(design);
  if (!found) {
    const ids = new Set(idsOf(design));
    let looked = walked(design as Row, ids);
    for (
      let size = -1;
      size !== ids.size;
      looked = walked(design as Row, ids)
    ) {
      size = ids.size;
      const left = new Set(queriesOf(looked.design));
      for (const id of queriesOf(design as Row)) if (!left.has(id)) ids.add(id);
    }
    const { design: used, still } = looked;
    found = {
      design: {
        ...used,
        surfaces: (used.surfaces as readonly Row[]).map(digested),
      },
      still,
    };
    if (Object.isFrozen(design)) known.set(design, found);
  }
  return found;
};

/** The design without what the company put away: the very same object where it
 * put nothing away, so that no byte of such a company can change. */
export const designInUse = <T>(design: T): T =>
  idsOf(design).size ? (asUsed(design as T & object).design as T) : design;
/** What still needs a box or a choice that would go, or nothing. */
export const stillNamed = (design: unknown): readonly StillNamed[] =>
  idsOf(design).size ? asUsed(design as object).still : [];

/** What the writer of a record is told: the one statement on its way to the one
 * wall. */
export interface AbsentInput {
  readonly fieldId: string;
  readonly label: string;
  readonly part: string;
  /** What is written for it stands in the history of the record as any value. */
  readonly classification: 'INTERNAL' | 'PUBLIC';
  /** The box is there; only these answers are not. */
  readonly options?: readonly {
    readonly optionId: string;
    readonly label: string;
  }[];
  readonly fill?: string;
}
export function absentInputs(
  design: unknown,
  entityId: string,
): readonly AbsentInput[] {
  const away = partsAwayOf(design);
  if (!away.length) return [];
  const fields = (design as { readonly fields: readonly Row[] }).fields;
  return fields.flatMap((field): AbsentInput[] => {
    if ((field.entity as Row).targetId !== entityId) return [];
    const fieldId = String(field.fieldId);
    const said = {
      fieldId,
      label: String(field.label),
      classification:
        field.classification === 'public'
          ? ('PUBLIC' as const)
          : ('INTERNAL' as const),
    };
    for (const { label: part, boxes } of away) {
      const box = boxes.find((one) => one.fieldId === fieldId);
      if (box) return [{ ...said, part, ...(box.fill && { fill: box.fill }) }];
    }
    return away.flatMap(({ label: part, choices }) => {
      const mine = new Set(
        choices.flatMap((one) =>
          one.fieldId === fieldId ? [one.optionId] : [],
        ),
      );
      const options = (
        ((field.fieldType as Row).options ?? []) as readonly Row[]
      ).flatMap(({ optionId, label }) =>
        mine.has(String(optionId))
          ? [{ optionId: String(optionId), label: String(label) }]
          : [],
      );
      return options.length ? [{ ...said, part, options }] : [];
    });
  });
}

/** The boxes of a type that the program itself fills in on a new record; read
 * from the design as it is used, which has the statement and not the fields. */
export const absentFills = (design: unknown, entityId: string): string[] =>
  partsAwayOf(design).flatMap(({ boxes }) =>
    boxes.flatMap(({ fieldId, fill, entityId: of }) =>
      fill !== undefined && of === entityId ? [fieldId] : [],
    ),
  );
