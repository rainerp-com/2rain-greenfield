import { canShowChanges } from './change-history.js';
import { taxReasonFieldIds } from './document-tax-schema.js';
import { lineFillGuardedFields } from './line-fill.js';
import { linkLabels } from './link-labels.js';
import type { CopyStarts } from './record-copy-schema.js';
import { isStartingValue } from './starting-value-schema.js';
import { active, rows, target, type Json } from './record-fact.js';

/**
 * COPY-RECORD-1: which record types can be copied with their lines into a new
 * record, and what goes along. A company says it; the act of the button block
 * reads the record as the person who presses, and the one writer of a record
 * with its lines makes the new one. A type without it compiles to the bytes it
 * had.
 */

export * from './record-copy-schema.js';

/** A lower runtime does not know the key and would show no such button. */
export const RECORD_COPY_OPERATION_READER = 290;
export interface RecordCopy {
  readonly id: string;
  readonly entityId: string;
  readonly label: string;
  readonly along: readonly string[];
  readonly starts: CopyStarts;
  readonly backLink?: string;
  readonly asksLink?: string;
  readonly asksField?: string;
}
export const recordCopiesOf = (def: unknown): readonly RecordCopy[] =>
  rows(def, 'recordCopies') as unknown as readonly RecordCopy[];
export const declaresRecordCopy = (def: unknown): boolean =>
  recordCopiesOf(def).length > 0;

/** One field or link of a form, as a copy sees it. */
export interface CopyPart {
  readonly id: string;
  readonly label: string;
  /** A link names the type it leads to; so does a text the form fills in by
   * choosing a record. */
  readonly linkTo?: string;
  readonly text?: true;
  readonly required: boolean;
  /** Left out, the form or the setup fills it in. */
  readonly starts: boolean;
  /** Why it is not offered; absent, a company may let it go along. */
  readonly never?: 'different' | 'day' | 'system';
}
export interface CopyKind {
  /** The link of these lines to the record; null: the record itself. */
  readonly relationId: string | null;
  readonly entityId: string;
  readonly label: string;
  readonly parts: readonly CopyPart[];
}
export interface CopyChoices {
  readonly label: string;
  /** The record first, then each kind of its lines. */
  readonly kinds: readonly CopyKind[];
  /** A kind of its lines has lines of its own, which stay behind. */
  readonly below: boolean;
}

const DAYS: ReadonlySet<unknown> = new Set([
  'dateFieldType',
  'dateTimeFieldType',
]);

/** SETS-1: the lines whose rows are the parts of other lines. */
const setsIn = (def: unknown) =>
  rows(def, 'operations').flatMap((operation) => {
    const host = (operation.lineStock as Json | undefined)?.host as
      Json | undefined;
    const sets = host?.sets as Json | undefined;
    return host && sets ? [{ lineEntity: host.lineEntity, sets }] : [];
  });

/** What every type of a design is asked with, worked out once. */
interface Design {
  readonly def: unknown;
  readonly linkName: (relation: Json) => string;
  readonly workedOut: ReadonlySet<string>;
  readonly started: ReadonlySet<string>;
  readonly lineNumbers: ReadonlySet<string>;
  /** Text fields a form fills in by choosing a record, with its type. */
  readonly pickers: ReadonlyMap<string, string>;
}
function designOf(def: unknown): Design {
  // An authored design has its stage fields nowhere, a normalized one has.
  const whole = { ...(def as object), stateMachines: [] } as never;
  const system = new Set<string>(lineFillGuardedFields(whole).workedOutIds);
  // Whoever filled in the record chose these; the tax itself is worked out.
  for (const id of [
    ...taxReasonFieldIds(whole),
    ...rows(def, 'documentTaxes').map((tax) =>
      String((tax.rules as Json | undefined)?.placeFieldId ?? ''),
    ),
  ])
    system.delete(id);
  // SETS-1: a part is written by the line it stands for, with what one needs.
  for (const { sets } of setsIn(def)) {
    system.add(String(sets.of));
    system.add(String(sets.each));
  }
  for (const machine of rows(def, 'stateMachines')) {
    const field = machine.stateField as Json | undefined;
    const [namespace, name] = String(machine.machineId).split(':');
    system.add(String(field?.fieldId ?? field?.targetId ?? ''));
    system.add(`${namespace!}:derived_state_field.${name!}`);
  }
  const started = new Set<string>();
  const lineNumbers = new Set<string>();
  const pickers = new Map<string, string>();
  const read = new Map(
    rows(def, 'queries').map((query) => [
      String(query.queryId),
      target(query.sourceEntity),
    ]),
  );
  for (const rule of rows(def, 'resolvedValues')) {
    if (rule.suggest !== true) started.add(String(rule.fieldId));
    // Where a price came from and who typed it is the server's to write.
    if (!isStartingValue(rule as never))
      for (const id of [
        rule.basisFieldId,
        rule.sourceRowFieldId,
        rule.referenceValueFieldId,
        rule.tableFieldId,
        rule.actorFieldId,
        (rule.selectionPolicy as Json | undefined)?.sourceRevisionFieldId,
      ])
        if (id !== undefined) system.add(String(id));
  }
  for (const surface of rows(def, 'surfaces')) {
    const editor = surface.documentEditor as Json | undefined;
    if (!editor || !active(surface)) continue;
    if (editor.lineNumberFieldId)
      lineNumbers.add(String(editor.lineNumberFieldId));
    // What a form writes by itself on every new record is nobody's to give.
    for (const key of ['createValues', 'lineCreateValues'])
      for (const { fieldId } of rows(editor, key)) system.add(String(fieldId));
    for (const key of ['headerFields', 'lineFields'])
      for (const field of rows(editor, key)) {
        const chosen = field.reference as Json | undefined;
        const of = read.get(String(chosen?.getQueryId ?? chosen?.queryId));
        if (of) pickers.set(String(field.fieldId), of);
        if (
          field.defaultNow === true ||
          field.defaultDaysFromToday !== undefined ||
          (field.presentation as Json | undefined)?.defaultValue !== undefined
        )
          started.add(String(field.fieldId));
      }
  }
  return {
    def,
    linkName: linkLabels(def),
    workedOut: system,
    started,
    lineNumbers,
    pickers,
  };
}

const childLinks = (def: unknown, entityId: string) =>
  rows(def, 'relations').filter(
    (r) =>
      active(r) &&
      r.ownership === 'parentScopedChild' &&
      target(r.targetEntity) === entityId,
  );
const createsOf = (def: unknown, entityId: string) =>
  rows(def, 'operations').filter(
    (op) =>
      active(op) &&
      (op.effect as Json | undefined)?.kind === 'createRecordEffect' &&
      target((op.effect as Json).entity) === entityId,
  );
const typeOf = (def: unknown, entityId: string) =>
  rows(def, 'entities').find((e) => e.entityId === entityId);

/** The fields a condition of the design asks about, however deep. */
const askedAbout = (condition: unknown): readonly string[] =>
  typeof condition !== 'object' || condition === null
    ? []
    : Object.entries(condition).flatMap(([key, value]) =>
        key === 'field' ? [target(value)] : askedAbout(value),
      );
/** Whether a new one can only be made in one state of a field that people see
 * as any other: an engine then moves it on when it posts, and writes what goes
 * with it, such as what is paid. The design has no word for which those are. */
const movedByAnEngine = (
  def: unknown,
  entityId: string,
  design: () => Design,
): boolean => {
  const asked = new Set(askedAbout(createsOf(def, entityId)[0]!.precondition));
  const own = rows(def, 'fields').filter(
    (field) =>
      active(field) &&
      target(field.entity) === entityId &&
      asked.has(String(field.fieldId)),
  );
  return own.some(({ fieldId }) => !design().workedOut.has(String(fieldId)));
};

/** Null: records of the type can be copied. Otherwise why not, as part of a
 * sentence ("..., because it has no page of its own"). */
export function recordCopyRefusal(
  def: unknown,
  entityId: string,
  design: () => Design = () => designOf(def),
): string | null {
  if (!active(typeOf(def, entityId))) return 'it is not in use';
  if (
    rows(def, 'relations').some(
      (r) =>
        active(r) &&
        r.ownership === 'parentScopedChild' &&
        target(r.sourceEntity) === entityId,
    )
  )
    return 'its records are lines of another record, and go along with that one';
  if (createsOf(def, entityId).length !== 1)
    return 'it does not have exactly one ordinary way to add a record';
  if (!canShowChanges(def, entityId)) return 'it has no page of its own';
  if (movedByAnEngine(def, entityId, design))
    return 'only its own steps move it on and write on it what was done or paid, which is not for a copy to carry over';
  return null;
}

function partsOf(design: Design, entityId: string, line: boolean): CopyPart[] {
  const { def, linkName, workedOut, started, lineNumbers, pickers } = design;
  const ownNumber = `${entityId.replace(':entity.', ':field.')}_line_number`;
  return [
    ...rows(def, 'fields').flatMap((field): CopyPart[] => {
      const id = String(field.fieldId);
      if (!active(field) || target(field.entity) !== entityId) return [];
      const kind = (field.fieldType as Json | undefined)?.kind;
      const key = field.businessKey as Json | string | undefined;
      const numbered = line && (id === ownNumber || lineNumbers.has(id));
      const starts =
        numbered || started.has(id) || field.defaultValue !== undefined;
      const required = field.presence === 'required';
      const never =
        numbered || workedOut.has(id) || field.numbering !== undefined
          ? ('system' as const)
          : // Different within one record only: it is another record now.
            key !== undefined &&
              key !== 'none' &&
              (typeof key === 'string' || key.scope !== 'parent')
            ? ('different' as const)
            : // A day starts anew, unless no copy could be made without it.
              DAYS.has(kind) && (starts || !required)
              ? ('day' as const)
              : undefined;
      return [
        {
          id,
          label: String(field.label),
          ...(pickers.has(id)
            ? { linkTo: pickers.get(id)! }
            : kind === 'textFieldType' && { text: true as const }),
          required,
          starts: starts || never === 'system',
          ...(never && { never }),
        },
      ];
    }),
    ...rows(def, 'relations').flatMap((relation): CopyPart[] => {
      const id = String(relation.relationId);
      return active(relation) &&
        relation.ownership === 'reference' &&
        target(relation.sourceEntity) === entityId
        ? [
            {
              id,
              ...(workedOut.has(id) && { never: 'system' as const }),
              label: linkName(relation),
              linkTo: target(relation.targetEntity),
              required:
                relation.required === true || relation.presence === 'required',
              starts: started.has(id),
            },
          ]
        : [];
    }),
  ];
}

const choicesIn = (design: Design, entityId: string): CopyChoices => {
  const { def } = design;
  const lines = childLinks(def, entityId).filter((r) => {
    const own = target(r.sourceEntity);
    return (
      own !== entityId &&
      active(typeOf(def, own)) &&
      createsOf(def, own).length === 1
    );
  });
  const label = (id: string) => String(typeOf(def, id)?.label ?? id);
  return {
    label: label(entityId),
    kinds: [
      {
        relationId: null,
        entityId,
        label: label(entityId),
        parts: partsOf(design, entityId, false),
      },
      ...lines.map((r) => {
        const own = target(r.sourceEntity);
        return {
          relationId: String(r.relationId),
          entityId: own,
          label: label(own),
          parts: partsOf(design, own, true),
        };
      }),
    ],
    below: lines.some(
      (r) => childLinks(def, target(r.sourceEntity)).length > 0,
    ),
  };
};
/** What a copy of a record of this type could take along, or null. */
export const copyChoices = (
  def: unknown,
  entityId: string,
): CopyChoices | null =>
  recordCopyRefusal(def, entityId) === null
    ? choicesIn(designOf(def), entityId)
    : null;
/** The same for every type that can be copied; the design is walked once. */
export function everyCopyChoice(
  def: unknown,
): readonly (CopyChoices & { readonly entityId: string })[] {
  let walked: Design | undefined;
  const design = () => (walked ??= designOf(def));
  return rows(def, 'entities').flatMap((entity) => {
    const entityId = String(entity.entityId);
    return recordCopyRefusal(def, entityId, design) === null
      ? [{ entityId, ...choicesIn(design(), entityId) }]
      : [];
  });
}

const quoted = (names: readonly string[]) =>
  names.map((name) => `“${name}”`).join(', ');
const nameIn = (kind: CopyKind, part: CopyPart) =>
  kind.relationId === null ? part.label : `${kind.label}: ${part.label}`;

/** Why a copy cannot be set up like this, in words, or null. */
export function recordCopyProblem(
  def: unknown,
  copy: RecordCopy,
): string | null {
  const why = recordCopyRefusal(def, copy.entityId);
  const type = String(typeOf(def, copy.entityId)?.label ?? copy.entityId);
  if (why) return `“${type}” cannot be copied, because ${why}.`;
  const { kinds } = choicesIn(designOf(def), copy.entityId);
  const all = kinds.flatMap(({ parts }) => parts);
  const [header] = kinds;
  const along = new Set(copy.along);
  const unknown = copy.along.find((id) => !all.some((part) => part.id === id));
  if (unknown)
    return `“${type}” and its lines have no such field or link (${unknown}).`;
  const never = all.filter((part) => part.never && along.has(part.id));
  if (never.length)
    return `${quoted(never.map(({ label }) => label))} cannot go along: a number the system gives, what is worked out, a day, or what must be different on each record starts anew.`;
  const own = (id: string | undefined) =>
    header!.parts.find((part) => part.id === id);
  if (
    copy.backLink &&
    (own(copy.backLink)?.linkTo !== copy.entityId || own(copy.backLink)?.never)
  )
    return `Choose a link of “${type}” to another “${type}” to lead back to the first one.`;
  if (
    copy.backLink &&
    (along.has(copy.backLink) || copy.asksLink === copy.backLink)
  )
    return `“${own(copy.backLink)!.label}” leads back to the first one, so it neither goes along nor is asked for.`;
  if (
    copy.asksLink &&
    (!own(copy.asksLink)?.linkTo || own(copy.asksLink)?.never)
  )
    return `Choose a link of “${type}” itself to ask for.`;
  const asked = own(copy.asksField);
  if (copy.asksField && (!asked?.text || asked.never === 'system'))
    return `Choose a text field of “${type}” itself to ask for, one that people fill in.`;
  if (!copy.along.length) return 'Say what goes along: tick at least one.';
  // Without these no copy could ever be saved.
  const missing = kinds.flatMap((kind) =>
    kind.relationId !== null && !kind.parts.some(({ id }) => along.has(id))
      ? []
      : kind.parts
          .filter(
            ({ id, required, starts }) =>
              required &&
              !starts &&
              !along.has(id) &&
              ![copy.backLink, copy.asksLink, copy.asksField].includes(id),
          )
          .map((part) => nameIn(kind, part)),
  );
  return missing.length
    ? `A new “${type}” cannot be saved without ${quoted(missing)}. Let it go along, ask for it, or give it a starting value.`
    : null;
}
/** What does not hold together in a release. A field or link that was taken
 * off since falls out, and a new required one is said at the press; neither
 * stops a company's next change. */
export function recordCopyStops(
  def: unknown,
): { readonly entityId: string; readonly message: string } | null {
  for (const { entityId } of recordCopiesOf(def))
    if (!typeOf(def, entityId))
      return { entityId, message: 'A copy is set up on no record type.' };
  return null;
}

/** One copy as the page and its engine read it. */
export interface BoundRecordCopy extends Omit<RecordCopy, 'along'> {
  /** The type that is asked for. */
  readonly asksType?: string;
  readonly kinds: readonly {
    readonly relationId: string | null;
    readonly entityId: string;
    readonly label: string;
    readonly fields: readonly string[];
    readonly links: readonly {
      /** The link, or the text field that holds the record. */
      readonly relationId: string;
      readonly text?: true;
      readonly entityId: string;
      readonly required: boolean;
    }[];
    /** Its rows that name a line by this link stay behind: that line goes
     * along, and writes its own. */
    readonly partOf?: string;
  }[];
  /** What the new one starts anew, by name. */
  readonly anew: readonly string[];
  /** Kinds of lines that stay behind. */
  readonly without: readonly string[];
  readonly below: boolean;
  readonly labels: Readonly<Record<string, string>>;
}
export function bindRecordCopies(def: unknown): readonly BoundRecordCopy[] {
  let walked: Design | undefined;
  const design = () => (walked ??= designOf(def));
  return recordCopiesOf(def).flatMap(({ along, ...copy }) => {
    // Nobody can add one any more, or it has no page: the button is idle.
    if (recordCopyRefusal(def, copy.entityId, design) !== null) return [];
    const { kinds, below } = choicesIn(design(), copy.entityId);
    const taken = new Set(along);
    const goes = kinds.filter(
      ({ relationId, parts }) =>
        relationId === null || parts.some(({ id }) => taken.has(id)),
    );
    const header = kinds[0]!;
    const own = (id: string | undefined, link: boolean) =>
      id !== undefined &&
      header.parts.some(
        (part) => part.id === id && (part.linkTo !== undefined) === link,
      )
        ? id
        : undefined;
    const { backLink, asksLink, asksField, ...rest } = copy;
    const asked = {
      ...(own(backLink, true) && { backLink }),
      ...(own(asksLink, true) && { asksLink }),
      ...(own(asksField, false) && { asksField }),
    };
    const asksType = header.parts.find(
      ({ id }) => id === asked.asksLink,
    )?.linkTo;
    const filled = new Set(Object.values(asked));
    /** Where the line that names a set goes along with it. */
    const partsGoWith = (entityId: string) => {
      const found = setsIn(def).find(
        ({ lineEntity, sets }) =>
          lineEntity === entityId &&
          taken.has(String(sets.thing)) &&
          // How many may be worked out: then it is, on the new line too.
          (taken.has(String(sets.quantity)) ||
            design().workedOut.has(String(sets.quantity))),
      );
      return found && { partOf: String(found.sets.of) };
    };
    return [
      {
        ...rest,
        ...asked,
        ...(asksType && { asksType }),
        kinds: goes.map(({ parts, ...kind }) => ({
          ...kind,
          ...partsGoWith(kind.entityId),
          fields: parts.flatMap(({ id, linkTo, never }) =>
            linkTo === undefined && !never && taken.has(id) ? [id] : [],
          ),
          links: parts.flatMap(({ id, linkTo, required, never }) =>
            linkTo !== undefined && !never && taken.has(id)
              ? [
                  {
                    relationId: id,
                    ...(id.includes(':field.') && { text: true as const }),
                    entityId: linkTo,
                    required,
                  },
                ]
              : [],
          ),
        })),
        anew: goes.flatMap((kind) =>
          kind.parts
            .filter(
              ({ id, never }) =>
                never !== 'system' && !taken.has(id) && !filled.has(id),
            )
            .map((part) => nameIn(kind, part)),
        ),
        without: kinds
          .filter((kind) => !goes.includes(kind))
          .map(({ label }) => label),
        below,
        labels: Object.fromEntries(
          goes.flatMap(({ parts }) =>
            parts.map(({ id, label }) => [id, label]),
          ),
        ),
      },
    ];
  });
}
/** The copies of a pinned surface payload. */
export const pinnedRecordCopies = (
  surfacePayload: unknown,
): readonly BoundRecordCopy[] =>
  (
    surfacePayload as {
      readonly recordCopies?: readonly BoundRecordCopy[];
    } | null
  )?.recordCopies ?? [];
