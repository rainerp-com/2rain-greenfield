/**
 * PARTS-1: which boxes and answers a company put away with a part, and the one
 * function that says what its design is without them. The design holds them by
 * their IDs, worked out when the part was put away (`partAwayOf`), so nobody who
 * compiles or reads a release asks the register of today.
 *
 * `designInUse` is THE statement: the compiler lowers it, whoever reads a stored
 * release compares with it, and the check of a set-up walks it. The design itself
 * stays whole, and so does the storage: what was typed stays, and so does every
 * limit on a box. What a role may not see is hidden again when the box is back.
 *
 * As `role-reads.ts` does it, the whole design is walked, and each place that
 * names something that goes is looked up in a closed list. A place that is not
 * there still needs it: the part is not put away, and that place is named.
 */
import type { EnginePart } from './engine-parts.js';
import {
  statementOf,
  statementProblem,
  type PartStatement,
} from './part-statement.js';
import { fieldValueProblem, type FieldValueContract } from './field-value.js';
import {
  layoutDigest,
  pageLayout,
  reboundLayout,
  showWhenAnswers,
  showWhenCondition,
  type LayoutDefinition,
  type LayoutShowWhen,
  type SurfaceLayout,
} from './layout.js';
import { linkLabels } from './link-labels.js';
import {
  AbsentInputSchema,
  NumericFillKind,
  type AbsentInput,
  type PartFill,
} from './parts-away-schema.js';
import { active, rows, target } from './record-fact.js';
import { partWords } from './role-reads.js';
import { writersOf } from './row-writers.js';

export type { AbsentInput };

type Row = Readonly<Record<string, unknown>>;

/** An older runtime would not know that a write is told what is not there. */
export const PARTS_AWAY_OPERATION_READER = 423;
/** A previous reader would remove a company-specific field everywhere. */
export const PART_STATEMENT_OPERATION_READER = 424;

/** A binary rule names the other part, in both declarations. */
type Shared = {
  readonly oneValue?: true | undefined;
  readonly and?: string | undefined;
  readonly or?: string | undefined;
};
export type BoxAway = Shared &
  (
    | {
        readonly fieldId: string;
        readonly entityId: string;
        readonly fill?: PartFill | undefined;
      }
    | { readonly relationId: string; readonly entityId: string }
  );
export interface PartAway extends PartStatement {
  readonly partId: string;
  readonly label: string;
  readonly boxes: readonly BoxAway[];
  readonly choices: readonly {
    readonly fieldId: string;
    readonly optionId: string;
  }[];
}
export const partsAwayOf = (design: unknown): readonly PartAway[] =>
  (design as { readonly partsAway?: readonly PartAway[] } | null)?.partsAway ??
  [];
/** Whether a design has anything to be told of: an empty key asks nothing. */
export const hasPartsAway = (design: unknown): boolean =>
  partsAwayOf(design).length > 0;
export const boxId = (box: BoxAway): string =>
  'fieldId' in box ? box.fieldId : box.relationId;

export const ofOneCompany = ({ width }: PartAway) =>
  width === 'company' || width === 'item';
export const hasPartStatement = (design: unknown): boolean =>
  partsAwayOf(design).some(
    (part) =>
      part.width !== undefined || part.boxes.some((box) => box.and || box.or),
  );

/** The ordinary release must retain every field whose presence depends on
 * the company or item. Only a design-wide absence removes one for everyone.
 * For A or B, removing one leaves the other. For A and B, either removal
 * suffices. The writer gets just one filler in both cases. */
function awayForAll(design: unknown): readonly PartAway[] {
  const all = partsAwayOf(design);
  if (!hasPartStatement(design)) return all;
  const whole = all.filter((part) => !ofOneCompany(part));
  const absent = new Set(whole.map(({ partId }) => partId));
  const taken = new Set<string>();
  return whole.map((part) => ({
    ...part,
    boxes: part.boxes.filter((box) => {
      if (box.or && !absent.has(box.or)) return false;
      const id = boxId(box);
      if (taken.has(id)) return false;
      taken.add(id);
      return true;
    }),
  }));
}

/** Until an outside writer checks the company in the write, its own
 * independent field list cannot offer these fields or links. */
export function companyBoxIds(design: unknown): Set<string> {
  return new Set(
    partsAwayOf(design)
      .filter(ofOneCompany)
      .flatMap(({ boxes, choices }) => [
        ...boxes.map(boxId),
        ...choices.map(({ fieldId }) => fieldId),
      ]),
  );
}

/** Where a box, a choice or a column of one may be named, and what goes with it:
 * the row the path stops at. */
const GOES: readonly RegExp[] = [
  /^(fields\[\])\.fieldId$/u,
  /^(relations\[\])\.relationId$/u,
  /^(fields\[\]\.fieldType\.options\[\])\.optionId$/u,
  // What limits or describes this very box, and nothing else.
  /^((?:dateTimeFields|logicalFields|createOnlyFields)\[\])\.fieldId$/u,
  /^(entities\[\]\.reportSource\.(?:amounts|dates)\[\])\.fieldId$/u,
  /^(queries\[\]\.selections\[\])\.field\.targetId$/u,
  // A read that finds a record by it alone goes whole, and what asks that read is
  // looked at in its turn (`usedOf`).
  /^(queries\[\])\.resolveMatchKeys\[\]\.field\.targetId$/u,
  /^(surfaces\[\]\.list\.columns\[\])\.field$/u,
  // A list of the company's own calls a column by what it shows (`namedIn`).
  /^(surfaces\[\]\.list\.columns\[\])\.columnId$/u,
  /^(surfaces\[\]\.list\.columns\[\]\.statusRoles\[\])\.value$/u,
  /^(surfaces\[\]\.list\.filters\[\])\.field$/u,
  /^(surfaces\[\]\.list\.filters\[\]\.options\[\])\.value$/u,
  // A saved list that is narrowed by it goes whole: never one row too many.
  /^(surfaces\[\]\.list\.views\[\])\.(?:filters|linked)\[\]\.(?:field|relation|value|values\[\])$/u,
  /^(surfaces\[\]\.list\.views\[\])\.(?:before\.field$|conditions\.|viewId$)/u,
  /^(surfaces\[\]\.list\.views\[\]\.(?:totals|layout\.columns)\[\])$/u,
  /^(surfaces\[\]\.list\.views\[\]\.layout\.sort\[\])\.columnId$/u,
  /^(surfaces\[\]\.form\.fields\[\])\.fieldId$/u,
  /^(surfaces\[\]\.form\.references\[\])\.field$/u,
  /^(surfaces\[\]\.form\.omit\[\])$/u,
  /^(surfaces\[\]\.composition\.fields\[\])\.field$/u,
  /^(surfaces\[\]\.composition\.children\[\]\.columns\[\])\.field$/u,
  /^(surfaces\[\]\.composition\.children\[\]\.totals\[\])$/u,
  /^(surfaces\[\]\.composition\.children\[\]\.sort\[\])\.fieldId$/u,
  /^(surfaces\[\]\.composition\.presentation\.header\.(?:subtitle|facts)\[\])$/u,
  /^(surfaces\[\]\.composition\.presentation\.(?:print\.totals|blocks\[\]\.columns)\[\])$/u,
  // The button that opens the record a link names.
  /^(surfaces\[\]\.composition\.actions\[\])\.navigate\.record\.field$/u,
  /^(surfaces\[\]\.documentEditor\.(?:header|line)(?:Fields|Relations)\[\])\.fieldId$/u,
  /^(surfaces\[\]\.documentEditor\.(?:header|line)Fields\[\]\.reference\.detailFieldIds\[\])$/u,
  /^(catalogPricing\.item\.detailFieldIds\[\])$/u,
  /^(recordCopies\[\]\.along\[\])$/u,
  // An arrangement keeps its place in the design, and finds it again.
  /^(surfaces\[\]\.layouts\[\]\.body\.sections\[\]\.fields\[\])\.(?:id|binding)$/u,
];
/** A list that nothing is left of: it may be empty, its key goes, or what it
 * stands in goes. Anywhere else the place still needs what would go. */
const MAY_BE_EMPTY: readonly RegExp[] = [
  /^surfaces\[\]\.list\.(?:views|filters|columns\[\]\.statusRoles)$/u,
  /^surfaces\[\]\.list\.views\[\]\.layout\.sort$/u,
  /^surfaces\[\]\.composition\.(?:fields|actions)$/u,
  /^surfaces\[\]\.composition\.presentation\.header\.(?:subtitle|facts)$/u,
  /^surfaces\[\]\.layouts\[\]\.body\.sections\[\]\.fields$/u,
  /^relations$/u,
];
const KEY_GOES: readonly RegExp[] = [
  /^(?:dateTimeFields|logicalFields|createOnlyFields|formulaRules)$/u,
  /^entities\[\]\.reportSource\.(?:amounts|dates)$/u,
  /^surfaces\[\]\.list\.views\[\]\.totals$/u,
  /^surfaces\[\]\.form\.(?:fields|references|omit)$/u,
  /^surfaces\[\]\.composition\.children\[\]\.totals$/u,
  /^surfaces\[\]\.documentEditor\.(?:header|line)Relations$/u,
  /^surfaces\[\]\.composition\.presentation\.print\.totals$/u,
  /^surfaces\[\]\.documentEditor\.(?:header|line)(?:Fields|Relations)\[\]\.reference\.detailFieldIds$/u,
  /^surfaces\[\]\.layouts\[\]\.body\.showWhen$/u,
];
const ROW_GOES: readonly RegExp[] = [
  /^(surfaces\[\]\.composition\.presentation\.blocks\[\])\.columns$/u,
];
/** Where a page says its own columns: each is named there, by an ID of the page. */
const COLUMNS =
  /^surfaces\[\]\.(?:list\.columns|composition\.(?:fields|children\[\]\.columns))\[\]$/u;
/** An object of which no part is left goes with its key. */
const WHOLE_GOES: ReadonlySet<string> = new Set([
  'entities[].reportSource',
  'surfaces[].form',
]);
const SAYS_NOTHING: ReadonlySet<string> = new Set([
  'kind',
  'schemaVersion',
  'version',
]);

export interface StillNamed {
  readonly id: string;
  readonly path: string;
  /** What an owner calls the row it stands in. */
  readonly where: string;
}
const isObject = (value: unknown): value is Row =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * The ID of these that a text says: itself, or one inside a longer ID. A column of
 * a linked record is called by the links it goes by and its box
 * (`x:linked.relation.a.to.field.b`, `record-sources.ts`), and so may be whatever
 * else is called by what it shows. How an ID looks is not asked: one of these
 * stands in the text, whole, between two dots or at its end.
 */
const namedIn = (
  text: string,
  among: ReadonlySet<string>,
): string | undefined => {
  if (among.has(text)) return text;
  const at = text.indexOf(':');
  if (at < 0 || !text.includes('.', at) || /\s/u.test(text)) return undefined;
  const [space, rest] = [text.slice(0, at + 1), `${text.slice(at + 1)}.`];
  for (const id of among)
    if (id.startsWith(space) && rest.includes(`.${id.slice(space.length)}.`))
      return id;
  return undefined;
};

/** The IDs of these that are written anywhere in it. */
const written = (value: unknown, among: ReadonlySet<string>): string[] => {
  if (typeof value === 'string') {
    const id = namedIn(value, among);
    return id === undefined ? [] : [id];
  }
  return typeof value === 'object' && value !== null
    ? Object.values(value).flatMap((one) => written(one, among))
    : [];
};

const GONE = Symbol('gone');
/** What a place that is more than a name says of itself: it goes, it is another
 * row, it still needs this, or it is walked as any other. */
type Ruled =
  typeof GONE | { readonly row: Row } | { readonly needs: string } | null;

/** What a role is kept from stays even in the design in use, though the box is not
 * there: a file, a saved text or a request made before still tells its value, and
 * each asks the live release who may be told. Whose records the role sees is a
 * limit by the link: that needs it. */
function roleEntry(entry: Row, ids: ReadonlySet<string>): Ruled {
  const need = [entry.ownRelationId, entry.ownTreeId].find((id) =>
    ids.has(String(id)),
  );
  return need === undefined ? { row: entry } : { needs: String(need) };
}

/** A field that shows only for an answer of a box that went: with a filler the
 * answer is known. One that would never be asked still needs the box. */
function waits(
  rule: LayoutShowWhen,
  ids: ReadonlySet<string>,
  fills: ReadonlyMap<string, PartFill>,
): Ruled {
  if (ids.has(rule.field)) return GONE;
  const asked = showWhenAnswers(rule);
  if (!asked) return null;
  if (ids.has(asked.on)) {
    const fill = fills.get(asked.on);
    return !fill || asked.values.includes(String(fill.value))
      ? GONE
      : { needs: asked.on };
  }
  const values = asked.values.filter((value) => !ids.has(value));
  if (values.length === asked.values.length) return null;
  if (!values.length) return { needs: asked.values[0]! };
  return {
    row:
      'when' in rule
        ? { ...rule, when: showWhenCondition(asked.on, values, false) }
        : { ...rule, values },
  };
}

function walked(design: Row, ids: ReadonlySet<string>, byCompany = false) {
  const still: StillNamed[] = [];
  /** The columns of the page that is walked which show what went. */
  let columns: ReadonlySet<string> = new Set();
  const fills = new Map(
    awayForAll(design).flatMap(({ boxes }) =>
      boxes.flatMap((box): [string, PartFill][] =>
        'fieldId' in box && box.fill ? [[box.fieldId, box.fill]] : [],
      ),
    ),
  );
  let every: ReadonlySet<string> | undefined;
  /** What saves a record. Every other operation is a step, and a rule bound to one
   * is its condition: without it the step would be open to all. */
  let saves: ReadonlySet<string> | undefined;
  const ruled = (path: string, row: Row): Ruled => {
    if (path === 'roleReads[]') return roleEntry(row, ids);
    if (path === 'surfaces[].layouts[].body.showWhen[]')
      return waits(row as unknown as LayoutShowWhen, ids, fills);
    // A check made when a record is saved, of boxes of this part alone.
    if (!byCompany && path === 'formulaRules[]') {
      every ??= new Set([
        ...rows(design, 'fields').map((one) => String(one.fieldId)),
        ...rows(design, 'relations').map((one) => String(one.relationId)),
      ]);
      const reads = written([row.predicate, row.fieldAnchors], every);
      if (!reads.length || !reads.every((id) => ids.has(id))) return null;
      saves ??= new Set(
        rows(design, 'operations').flatMap(({ operationId, effect }) =>
          ['createRecordEffect', 'updateRecordEffect'].includes(
            String((effect as Row | undefined)?.kind),
          )
            ? [String(operationId)]
            : [],
        ),
      );
      const bound = row.boundOperationIds as readonly string[] | undefined;
      return bound?.every((id) => saves!.has(id)) === false
        ? { needs: reads[0]! }
        : GONE;
    }
    return null;
  };
  /** Two pages may call different columns the same: only a page's own count. */
  const columnsGone = (surface: Row): ReadonlySet<string> => {
    const [went, kept] = [new Set<string>(), new Set<string>()];
    const look = (value: unknown, path: string): void => {
      if (Array.isArray(value)) for (const one of value) look(one, `${path}[]`);
      else if (isObject(value))
        if (COLUMNS.test(path))
          ([value.field, value.columnId].some(
            (one) => namedIn(String(one), ids) !== undefined,
          )
            ? went
            : kept
          ).add(String(value.columnId));
        else
          for (const [key, one] of Object.entries(value))
            look(one, `${path}.${key}`);
    };
    look(surface, 'surfaces[]');
    return new Set([...went].filter((id) => !kept.has(id)));
  };
  let gone: string | null = null;
  const needed = (id: string, path: string, where: string) => {
    still.push({
      id,
      path,
      where: where || partWords(path.replace(/[.[].*$/u, '')),
    });
  };
  const goes = (path: string, id: string, where: string): string | null => {
    for (const one of GOES) {
      const found = one.exec(path);
      if (found) return found[1]!;
    }
    needed(id, path, where);
    return null;
  };
  const emptied = (path: string, id: string, where: string): unknown => {
    if (MAY_BE_EMPTY.some((one) => one.test(path))) return [];
    if (KEY_GOES.some((one) => one.test(path))) return GONE;
    for (const one of ROW_GOES) {
      const found = one.exec(path);
      if (found) {
        gone = found[1]!;
        return [];
      }
    }
    needed(id, path, where);
    return [];
  };
  const walk = (value: unknown, path: string, where: string): unknown => {
    if (typeof value === 'string') {
      const id = path === 'queries[].queryId' ? undefined : namedIn(value, ids);
      if (
        id !== undefined ||
        (columns.has(value) && !COLUMNS.test(path.replace(/\.columnId$/u, '')))
      )
        gone = goes(path, id ?? value, where);
      return gone === path ? ((gone = null), GONE) : value;
    }
    if (Array.isArray(value)) {
      let same = true;
      const out: unknown[] = [];
      let last: unknown;
      for (const entry of value) {
        const kept = walk(entry, `${path}[]`, where);
        if (gone !== null) return value;
        // The storage plan names each read of a type: one that goes is retired,
        // as the page or the act of a part is, and nobody can ask it.
        if (kept === GONE && path === 'queries') {
          const { resolveMatchKeys, ...rest } = entry as Row;
          const keys = rows({ resolveMatchKeys }, 'resolveMatchKeys').filter(
            (one) => !written(one, ids).length,
          );
          out.push({
            ...(walk(rest, 'queries[]', where) as Row),
            ...(resolveMatchKeys !== undefined && { resolveMatchKeys: keys }),
            lifecycle: 'retired',
          });
        } else if (kept !== GONE) out.push(kept);
        else last = entry;
        if (kept !== entry) same = false;
      }
      return same
        ? value
        : out.length
          ? out
          : emptied(path, written(last, ids)[0] ?? '', where);
    }
    if (!isObject(value)) return value;
    // What the design itself retired is read by nobody.
    if (
      value.lifecycle === 'retired' &&
      path !== 'fields[]' &&
      path !== 'relations[]'
    )
      return value;
    const named =
      [value.label, value.title, value.message].find(
        // A page calls the column of its heading a title, by an ID.
        (one): one is string =>
          typeof one === 'string' && !/^[a-z][a-z0-9.]*:/u.test(one),
      ) ?? where;
    if (path === 'surfaces[]') columns = columnsGone(value);
    const says = ruled(path, value);
    if (says === GONE) return GONE;
    if (says && 'needs' in says) {
      needed(says.needs, path, named);
      return value;
    }
    if (says) return says.row;
    let same = true;
    const out: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value)) {
      const at = path ? `${path}.${key}` : key;
      const id = namedIn(key, ids);
      if (id !== undefined) needed(id, `${path}.{key}`, named);
      // The statement itself, and what is only told about the past.
      const kept =
        at === 'partsAway' || at === 'impactAnalyses'
          ? entry
          : walk(entry, at, named);
      if (gone !== null) return gone === path ? ((gone = null), GONE) : value;
      if (kept !== GONE) out[key] = kept;
      if (kept !== entry) same = false;
    }
    return same
      ? value
      : WHOLE_GOES.has(path) &&
          Object.keys(out).every((key) => SAYS_NOTHING.has(key))
        ? GONE
        : out;
  };
  return { design: walk(design, '', '') as Row, still };
}

/** What may go although it is no box: a read, and a saved list. Whoever names one
 * that went is looked at in its turn: a press that waits until that list is empty
 * would wait for the whole list. */
const namedThings = (design: Row): string[] => [
  ...rows(design, 'queries').flatMap((one) =>
    active(one) ? [String(one.queryId)] : [],
  ),
  ...rows(design, 'surfaces')
    .filter(active)
    .flatMap(({ list }) =>
      rows(list, 'views').map(({ viewId }) => String(viewId)),
    ),
];
/** Each arrangement says of its page what that is now, and carries its own digest
 * again: a field that lost an answer is another field to it, and a shorter page has
 * other boxes under "More details". */
const arranged = (surface: Row, design: Row): Row => {
  if (!Array.isArray(surface.layouts) || surface.lifecycle === 'retired')
    return surface;
  let same = true;
  const layouts = (surface.layouts as readonly SurfaceLayout[]).map((one) => {
    const body = reboundLayout(
      one.body,
      pageLayout(design as unknown as LayoutDefinition, surface, one.body.mode)
        ?.body ?? null,
    );
    const resultLayoutDigest = layoutDigest(body);
    if (resultLayoutDigest === one.resultLayoutDigest) return one;
    same = false;
    return { ...one, body, resultLayoutDigest };
  });
  return same ? surface : { ...surface, layouts };
};

export interface UsedDesign<T> {
  /** The very same object where nothing was put away, so that no byte of such a
   * company can change. */
  readonly design: T;
  /** The places that still need something that would go. */
  readonly still: readonly StillNamed[];
}
const known = new WeakMap<object, UsedDesign<unknown>>();
export function usedOf<T>(design: T): UsedDesign<T> {
  const ids = new Set(
    awayForAll(design).flatMap(({ boxes, choices }) => [
      ...boxes.map(boxId),
      ...choices.map(({ optionId }) => optionId),
    ]),
  );
  if (!ids.size) return { design, still: [] };
  const whole = design as T & Row;
  const before = known.get(whole);
  if (before) return before as UsedDesign<T>;
  let looked = walked(whole, ids);
  for (let size = -1; size !== ids.size; looked = walked(whole, ids)) {
    size = ids.size;
    const left = new Set(namedThings(looked.design));
    for (const id of namedThings(whole)) if (!left.has(id)) ids.add(id);
  }
  const found = {
    design: {
      ...looked.design,
      surfaces: rows(looked.design, 'surfaces').map((one) =>
        arranged(one, looked.design),
      ),
    },
    still: looked.still,
  } as unknown as UsedDesign<T>;
  if (Object.isFrozen(whole)) known.set(whole, found);
  return found;
}
/** The design without what the company put away. */
export const designInUse = <T>(design: T): T => usedOf(design).design;
/** What still needs a box or a choice that would go, or nothing. */
export const stillNamed = (design: unknown): readonly StillNamed[] =>
  usedOf(design).still;

/** What a part has in this design, as it is stored when the part is put away. */
export const partAwayOf = (design: unknown, part: EnginePart): PartAway => {
  const { partId, label, boxes, choices } = part;
  const typeOf = new Map([
    ...rows(design, 'fields').map(
      (one) => [String(one.fieldId), target(one.entity)] as const,
    ),
    ...rows(design, 'relations').map(
      (one) => [String(one.relationId), target(one.sourceEntity)] as const,
    ),
  ]);
  return {
    partId,
    label,
    ...statementOf(design, part),
    boxes: (boxes?.(design) ?? []).map((box): BoxAway => {
      const id = 'fieldId' in box ? box.fieldId : box.relationId;
      const entityId = typeOf.get(id);
      if (!entityId)
        throw new Error(
          `Engine part ${partId} names no box of this design: ${id}`,
        );
      const { readByEngine, ...rest } = box;
      return { ...rest, entityId, ...(readByEngine && { oneValue: true }) };
    }),
    choices: [...(choices?.(design) ?? [])],
  };
};

export interface PartAwayProblem {
  readonly subject: string;
  /** For the owner: what cannot be put away, and why. */
  readonly rule: string;
}
/**
 * The first reason why what a design says of its parts cannot hold, or null: a
 * filler that is no value of its box, a must that nothing fills, a box that is of
 * two parts, one that an engine writes past the wall. Then what still names it.
 */
export function partsAwayProblem(
  design: unknown,
  /** How the compiler describes a box to whoever writes it. */
  contractOf: (fieldId: string) => FieldValueContract | undefined,
  /** What `usedOf` said, for whoever asked it already. */
  { still: needs }: UsedDesign<unknown> = usedOf(design),
): PartAwayProblem | null {
  const all = partsAwayOf(design);
  if (!all.length) return null;
  const invalid = statementProblem(
    design,
    all,
    partAwayOf,
    (id) => walked(design as Row, new Set([id]), true).still.length > 0,
  );
  if (invalid) return invalid;
  const fields = new Map(
    rows(design, 'fields').map((one) => [String(one.fieldId), one] as const),
  );
  const relations = new Map(
    rows(design, 'relations').map(
      (one) => [String(one.relationId), one] as const,
    ),
  );
  const linkLabel = linkLabels(design);
  const away = new Map<string, string>();
  const firstBoxes = new Map<string, string>();
  const answers = new Set(
    all.flatMap(({ choices }) => choices.map(({ optionId }) => optionId)),
  );
  for (const { partId, label: part, boxes, choices } of all) {
    const refuse = (subject: string, name: string, why: string) => ({
      subject,
      rule: `“${name}” cannot be put away with “${part}”: ${why}`,
    });
    const written = (subject: string, name: string, entityId: string) => {
      const writer = writersOf(design, entityId)[0];
      return writer
        ? refuse(
            subject,
            name,
            `${writer} also writes such records, and does not leave a box out yet.`,
          )
        : null;
    };
    for (const box of boxes) {
      const id = boxId(box);
      const row = fields.get(id) ?? relations.get(id);
      const type = target('fieldId' in box ? row?.entity : row?.sourceEntity);
      if (!row || fields.has(id) !== 'fieldId' in box || type !== box.entityId)
        return refuse(id, id, 'this design has no such box.');
      const name =
        'fieldId' in box ? String(row.label) : linkLabel(row as never);
      const other = away.get(id);
      if (other !== undefined) {
        // statementProblem checked both declarations, including the filler.
        if ((box.and ?? box.or) === firstBoxes.get(id) && firstBoxes.has(id))
          continue;
        return refuse(id, name, `it is of “${other}” already.`);
      }
      firstBoxes.set(id, partId);
      away.set(id, part);
      if (!active(row)) continue;
      const past = written(id, name, type);
      if (past) return past;
      if (!('fieldId' in box)) {
        if (row.ownership !== 'reference')
          return refuse(id, name, 'it says which record a line stands under.');
        if (row.required)
          return refuse(
            id,
            name,
            'it must be filled in, and no value stands for a record nobody chose.',
          );
        continue;
      }
      if (!box.fill) {
        if (box.oneValue && row.defaultSemantics === 'declaredDefault')
          return refuse(
            id,
            name,
            'the records are empty here, but a new record would get the default value.',
          );
        if (
          row.presence === 'required' &&
          row.defaultSemantics !== 'declaredDefault'
        )
          return refuse(
            id,
            name,
            'it must be filled in, and the part does not say with what.',
          );
        continue;
      }
      if ((row.businessKey ?? 'none') !== 'none')
        return refuse(
          id,
          name,
          'its value may stand only once, and every record would get the same.',
        );
      if (row.numbering)
        return refuse(id, name, 'the program numbers it by itself.');
      const contract = contractOf(id);
      if (contract?.fieldKind === 'addressFieldType')
        return refuse(id, name, 'no fixed value stands for an address.');
      if (
        !contract ||
        fieldValueProblem(contract, box.fill.value) ||
        (row.presence === 'required' &&
          contract.fieldKind === 'textFieldType' &&
          typeof box.fill.value === 'string' &&
          box.fill.value.trim() === '') ||
        answers.has(String(box.fill.value))
      )
        return refuse(
          id,
          name,
          `“${String(box.fill.value)}”, which would be written for it, is no value it can have.`,
        );
    }
    for (const { fieldId, optionId } of choices) {
      const row = fields.get(fieldId);
      const options = rows(row?.fieldType, 'options');
      const answer = options.find((one) => one.optionId === optionId);
      if (!row || !answer)
        return refuse(optionId, optionId, 'this design has no such answer.');
      const name = String(answer.label);
      const other = away.get(optionId);
      if (other !== undefined)
        return refuse(optionId, name, `it is of “${other}” already.`);
      away.set(optionId, part);
      if (!active(row)) continue;
      const declared = row.defaultValue;
      if (
        row.defaultSemantics === 'declaredDefault' &&
        (declared === optionId ||
          (declared as Row | undefined)?.value === optionId)
      )
        return refuse(
          optionId,
          name,
          `it is the default answer in “${String(row.label)}”. Change the default first.`,
        );
      const past = written(optionId, name, target(row.entity));
      if (past) return past;
      if (
        row.presence === 'required' &&
        !boxes.some((box) => boxId(box) === fieldId) &&
        options.every((one) => answers.has(String(one.optionId)))
      )
        return refuse(
          optionId,
          name,
          `“${String(row.label)}” must be answered, and no answer would be left.`,
        );
    }
  }
  const still = needs[0];
  if (!still) return null;
  const part = all.find(
    ({ boxes, choices }) =>
      boxes.some((box) => boxId(box) === still.id) ||
      choices.some(({ optionId }) => optionId === still.id),
  );
  return {
    subject: still.id,
    rule: `“${(part ?? all[0]!).label}” cannot be put away: “${still.where}” still needs something of it (${still.path}).`,
  };
}

/** Null: not what the compiler writes. */
export const parseAbsentInputs = (
  value: unknown,
): readonly AbsentInput[] | null =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every((one) => AbsentInputSchema.safeParse(one).success)
    ? (value as AbsentInput[])
    : null;
/** By the whole design, which still has their names. What the design itself
 * retired is not told: nobody could send it before. */
export function absentInputs(
  design: unknown,
  entityId: string,
): readonly AbsentInput[] {
  const away = awayForAll(design);
  if (!away.length) return [];
  const linkLabel = linkLabels(design);
  const partOf = (id: string) =>
    away
      .flatMap(({ label, boxes }) => boxes.map((box) => ({ label, box })))
      .find(({ box }) => boxId(box) === id);
  return [
    ...rows(design, 'fields').flatMap((field): AbsentInput[] => {
      if (!active(field) || target(field.entity) !== entityId) return [];
      const fieldId = String(field.fieldId);
      const said = {
        fieldId,
        label: String(field.label),
        classification:
          field.classification === 'public'
            ? ('PUBLIC' as const)
            : ('INTERNAL' as const),
      };
      const mine = partOf(fieldId);
      if (mine) {
        const fill = 'fill' in mine.box ? mine.box.fill : undefined;
        const numeric = NumericFillKind.safeParse(
          (field.fieldType as Row | undefined)?.kind,
        );
        return [
          {
            ...said,
            part: mine.label,
            ...(fill && { fill }),
            ...(fill && numeric.success && { numericKind: numeric.data }),
          },
        ];
      }
      return away.flatMap(({ label: part, choices }) => {
        const gone = new Set(choices.map(({ optionId }) => optionId));
        const options = rows(field.fieldType, 'options').flatMap((one) =>
          gone.has(String(one.optionId))
            ? [{ optionId: String(one.optionId), label: String(one.label) }]
            : [],
        );
        return options.length ? [{ ...said, part, options }] : [];
      });
    }),
    ...rows(design, 'relations').flatMap((relation): AbsentInput[] => {
      const relationId = String(relation.relationId);
      const mine =
        active(relation) && target(relation.sourceEntity) === entityId
          ? partOf(relationId)
          : undefined;
      return mine
        ? [
            {
              relationId,
              label: linkLabel(relation as never),
              part: mine.label,
            },
          ]
        : [];
    }),
  ];
}

/** The boxes of a type that the program itself fills in on a new record. */
export const absentFills = (design: unknown, entityId: string): string[] =>
  awayForAll(design).flatMap(({ boxes }) =>
    boxes.flatMap((box) =>
      'fill' in box && box.fill && box.entityId === entityId
        ? [box.fieldId]
        : [],
    ),
  );
