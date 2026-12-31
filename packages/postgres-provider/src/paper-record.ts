/**
 * BILL-IN-1: from a paper that was read to a record with its lines, for ANY
 * record type. What the type asks, works out and links is taken from its own
 * design; this file names no type, no field and no trade.
 *
 * It writes nothing itself: it turns the answer into what the one writer of a
 * record with its lines is asked (`record-with-lines.ts`). What cannot be used
 * is left empty and MARKED, never guessed. The figures of the paper are
 * compared by that writer with what the design works out; none is written over
 * ours.
 */
import {
  startingEvidence,
  type CompiledStartingValue,
} from '../../canonical-model/src/starting-value-schema.js';
import type { DesignWords } from './design-words.js';
import type {
  PaperAnswer,
  PaperGiven,
  PaperLines,
  PaperLink,
  PaperMark,
  PaperRow,
  PaperTarget,
} from '../../runtime/src/file-lines.js';
import {
  isFillableKind,
  isNeverFilled,
  type DrawnField,
  type FillField,
  type UnsureReason,
} from '../../runtime/src/file-read.js';
import type {
  GivenLines,
  GivenPlace,
  GivenRecord,
} from '../../runtime/src/record-with-lines.js';
import type { RegisteredOperationDefinition } from '../../runtime/src/semantic-operation-gateway.js';

interface Ref {
  readonly targetId: string;
}
/** The parts of a design that say what a paper of a type can hold. */
export interface PaperDesign {
  readonly entities: readonly {
    readonly entityId: string;
    readonly label: string;
    readonly lifecycle?: string;
  }[];
  readonly fields: readonly {
    readonly fieldId: string;
    readonly label: string;
    readonly lifecycle?: string;
    readonly entity: Ref;
    readonly orderKey?: number;
    /** Different on every record: a code it can be found by. */
    readonly businessKey?: unknown;
    readonly fieldType: {
      readonly kind: string;
      readonly precision?: number;
      readonly scale?: number;
      readonly maximumLength?: number;
      readonly options?: readonly {
        readonly optionId: string;
        readonly label: string;
        readonly lifecycle?: string;
      }[];
    };
  }[];
  readonly relations: readonly {
    readonly relationId: string;
    readonly lifecycle?: string;
    readonly ownership: string;
    readonly sourceEntity: Ref;
    readonly targetEntity: Ref;
  }[];
  readonly rollups?: readonly {
    readonly fieldId: string;
    readonly entityId: string;
    readonly label: string;
    readonly relationId: string;
    readonly operator: string;
    readonly aggregandFieldId?: string;
    readonly lifecycle?: string;
  }[];
}

const live = (one: { readonly lifecycle?: string }) =>
  one.lifecycle === undefined || one.lifecycle === 'active';
const local = (id: string) => {
  const words = id.split('.').at(-1)!.replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** The type's one create, or none: then nothing can be made of a paper. */
const createOf = (
  operations: readonly RegisteredOperationDefinition[],
  entityId: string,
) => {
  const found = operations.filter(
    (one) =>
      one.lifecycle === 'active' &&
      one.effect.kind === 'createRecordEffect' &&
      one.effect.entity.targetId === entityId &&
      one.inputContract !== undefined,
  );
  return found.length === 1 ? found[0]! : undefined;
};

/** What a paper of this type can say: its fields and links, its kinds of lines
 * with theirs, and the figures that are worked out, to be compared. Null: the
 * type cannot be made from given values. */
export function paperTargetOf(
  design: PaperDesign,
  operations: readonly RegisteredOperationDefinition[],
  entityId: string,
  /** What the form calls its links; a line's by its link to the record. */
  words: Pick<DesignWords, 'link' | 'column'>,
  /** The text fields of the forms that keep another record's ID. */
  picks: ReadonlySet<string> = new Set(),
  /** Fields by which money goes somewhere that a person allowed one by one. */
  allowed: ReadonlySet<string> = new Set(),
): PaperTarget | null {
  const part = (typeId: string, parent: string | null) => {
    const contract = createOf(operations, typeId)?.inputContract;
    if (!contract) return null;
    const linkLabel = (relationId: string) =>
      parent === null
        ? words.link(relationId)
        : words.column(parent, relationId);
    const writable = new Set(contract.writableFieldIds);
    const assigned = new Set(
      (contract.assignedFields ?? []).map(({ fieldId }) => fieldId as string),
    );
    const derived = new Set(
      (contract.derivedFields ?? []).map(({ fieldId }) => fieldId as string),
    );
    const own = design.fields
      .filter((field) => live(field) && field.entity.targetId === typeId)
      .sort((a, b) => (a.orderKey ?? 0) - (b.orderKey ?? 0));
    const fields: FillField[] = [];
    const others: DrawnField[] = [];
    const picked: PaperLink[] = [];
    const evidence = new Set(
      (contract.resolvedValues ?? []).flatMap((rule) =>
        startingEvidence(rule as CompiledStartingValue),
      ),
    );
    for (const field of own) {
      const { fieldId, label, fieldType } = field;
      // Numbers of the system itself and what it notes beside a value.
      if (
        assigned.has(fieldId) ||
        evidence.has(fieldId) ||
        (parent !== null && fieldId.endsWith('_line_number'))
      )
        continue;
      if (
        picks.has(fieldId) &&
        writable.has(fieldId) &&
        (allowed.has(fieldId) || !isNeverFilled(fieldId, label))
      ) {
        picked.push({ relationId: fieldId, label, field: true });
        continue;
      }
      const asked =
        (writable.has(fieldId) || derived.has(fieldId)) &&
        isFillableKind(fieldType.kind) &&
        (allowed.has(fieldId) || !isNeverFilled(fieldId, label));
      if (!asked) {
        others.push({ label, currency: null, unit: null });
        continue;
      }
      const bounds = contract.fields.find((one) => one.fieldId === fieldId);
      fields.push({
        fieldId,
        label,
        help: null,
        kind: fieldType.kind as FillField['kind'],
        maximumLength:
          bounds?.bounds.maximumLength ?? fieldType.maximumLength ?? null,
        precision: bounds?.bounds.precision ?? fieldType.precision ?? null,
        scale: bounds?.bounds.scale ?? fieldType.scale ?? null,
        currency: null,
        unit: null,
        options: (fieldType.options ?? [])
          .filter(live)
          .map(({ optionId, label: name }) => ({ id: optionId, label: name })),
        allowedTexts: bounds?.allowedTexts ?? null,
        ...(derived.has(fieldId) && { compared: true as const }),
      });
    }
    // A total over lines, as the paper prints it: compared, never written.
    for (const total of design.rollups ?? [])
      if (total.entityId === typeId && live(total))
        fields.push({
          fieldId: total.fieldId,
          label: total.label,
          help: null,
          kind: 'exactDecimalFieldType',
          maximumLength: null,
          precision: null,
          scale: null,
          currency: null,
          unit: null,
          options: [],
          allowedTexts: null,
          compared: true,
        });
    return {
      fields,
      links: [
        ...picked,
        ...contract.relationInputs
          .filter(
            ({ relationId }) =>
              relationId !== parent &&
              (allowed.has(relationId) ||
                !isNeverFilled(relationId, linkLabel(relationId))),
          )
          .map(({ relationId }) => ({
            relationId,
            label: linkLabel(relationId),
          })),
      ],
      others,
    };
  };
  const header = part(entityId, null);
  if (!header) return null;
  const labelOf = (id: string) =>
    design.entities.find((one) => one.entityId === id)?.label ?? local(id);
  return {
    formName: labelOf(entityId),
    ...header,
    lines: design.relations.flatMap((relation): PaperLines[] => {
      if (
        !live(relation) ||
        relation.ownership !== 'parentScopedChild' ||
        relation.targetEntity.targetId !== entityId
      )
        return [];
      const lineType = relation.sourceEntity.targetId;
      const own = part(lineType, relation.relationId);
      return own
        ? [
            {
              ...own,
              entityId: lineType,
              parentRelationId: relation.relationId,
              label: labelOf(lineType),
            },
          ]
        : [];
    }),
  };
}

const UNSURE: Readonly<Record<UnsureReason, string>> = {
  unsure: 'The file could not be read with certainty here. Left empty.',
  notInSnippet:
    'The file does not show this value where it was read. Left empty.',
  moreDecimalsThanField:
    'The file states more decimals than this takes. Left empty.',
  filesDisagree: 'The file states different values for this. Left empty.',
  notAccepted: 'The file states something this cannot take. Left empty.',
};

/** Finds the record a paper names; it asks as whoever reads the paper. */
export type NameFinder = (
  relationId: string,
  label: string,
  words: string,
) => Promise<{ readonly id: string } | { readonly reason: string }>;

/** The answer as the writer takes it. A link that names no record, or several,
 * is left out and marked; the line itself stays. */
export async function paperGiven(
  target: PaperTarget,
  answer: PaperAnswer,
  find: NameFinder,
): Promise<PaperGiven> {
  const marks: PaperMark[] = [];
  const looked = new Map<string, ReturnType<NameFinder>>();
  const found = (relationId: string, label: string, words: string) => {
    const key = JSON.stringify([relationId, words]);
    const known = looked.get(key) ?? find(relationId, label, words);
    looked.set(key, known);
    return known;
  };
  const one = async (
    own: Pick<PaperTarget, 'links'>,
    row: PaperRow,
    place: Omit<GivenPlace, 'column'>,
  ): Promise<GivenRecord> => {
    const mark = (id: string | null, column: string | null, reason: string) =>
      void marks.push({ ...place, id, column, reason });
    const links: Record<string, string> = {};
    const picks: Record<string, string> = {};
    for (const { relationId, label, words, notes } of row.links) {
      const record = await found(relationId, label, words);
      if ('id' in record)
        (own.links.find((one) => one.relationId === relationId)?.field
          ? picks
          : links)[relationId] = record.id;
      else mark(relationId, label, record.reason);
      if (notes?.length)
        mark(relationId, label, `Check this: ${notes.join('; ')}.`);
    }
    for (const { fieldId, label, reason } of row.unsure)
      mark(fieldId, label, UNSURE[reason]);
    for (const { fieldId, label, notes, readings } of row.fields)
      if (notes?.length || readings?.length)
        mark(
          fieldId,
          label,
          `Check this: ${[...(notes ?? []), ...(readings?.length ? [`it can be read as ${readings.join(' or ')}`] : [])].join('; ')}.`,
        );
    if (
      place.line !== null &&
      row.fields.length + row.links.length + row.unsure.length === 0
    )
      mark(null, null, 'Nothing of this line could be read. It stands empty.');
    return {
      values: {
        ...Object.fromEntries(
          row.fields.map(({ fieldId, value }) => [fieldId, value]),
        ),
        ...picks,
      },
      links,
    };
  };
  const header = await one(target, answer, { kind: null, line: null });
  const lines: GivenLines[] = [];
  for (const [at, kind] of answer.lines.entries()) {
    const rows: GivenRecord[] = [];
    for (const [index, row] of kind.rows.entries())
      rows.push(
        await one(target.lines[at]!, row, {
          kind: kind.label,
          line: index + 1,
        }),
      );
    const { parentRelationId } = target.lines[at]!;
    if (rows.length)
      lines.push({
        entityId: kind.entityId,
        ...(parentRelationId && { parentRelationId }),
        rows,
      });
  }
  for (const notice of answer.notices)
    marks.push({
      kind: null,
      line: null,
      id: null,
      column: null,
      reason: notice,
      // It may name a sheet of the file; only what counts lines or tells of
      // hidden cells is the same for every paper.
      ...(!/^(?:\d+ lines? of the file could|Hidden sheets, rows)/u.test(
        notice,
      ) && { quotes: true as const }),
    });
  return { given: { ...header, lines }, marks };
}

/** Whether the paper says anything of this type at all: an advert does not. */
export const saysNothing = (answer: PaperAnswer): boolean =>
  answer.links.length === 0 &&
  answer.lines.every(({ rows }) =>
    rows.every(({ fields, links }) => fields.length + links.length === 0),
  );
