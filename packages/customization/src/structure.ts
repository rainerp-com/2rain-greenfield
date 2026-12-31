import { mustBeGiven } from '../../canonical-model/src/older-may-lack.js';
import { CanonicalIdSchema } from '@north-star/canonical-model';
import { z } from 'zod';

/**
 * BOM-3a: "Lines can contain another list" (`declareStructure`,
 * `docs/design-notes/BOM-PLANNING.md` §4.1). One generic member for any
 * company-owned record type with a lines table whose lines may link to
 * another record of the same type: a parts list, a recipe, a kit, a job
 * template. The platform keeps the type acyclic on every write and opens it
 * to any depth (≤ 8) with quantities multiplied.
 *
 * The shape is the design's whole shape, so later packets add no key.
 * BOM-3a builds the structure; the roll-up (`rollUp`) is BOM-3b and apply
 * refuses it in a sentence until then. Nothing is minted: the member names an
 * existing optional link on the lines to the same record type (the owner
 * adds it with "Add a link"), so it records no IDs.
 */
const id = CanonicalIdSchema;

export const DeclareStructureSchema = z.strictObject({
  kind: z.literal('declareStructure'),
  schemaVersion: z.literal('v6'),
  /** S: a company-owned record type you built ("Parts list"). */
  recordType: id,
  /** Its lines table's parent relation (absent: the child link's lines). */
  lines: id.optional(),
  /** An optional link on those lines to the same record type ("Sub-list"). */
  child: id,
  /** A number field on the lines: how many per one of this list. */
  quantity: id,
  /** A number field on the record: how many one list makes (absent = 1). */
  batch: id.optional(),
  /** A link on the lines to an Item (a leaf part). */
  item: id.optional(),
  /** A link on the record to the Item this list makes (planning). */
  makes: id.optional(),
  /** A yes/no field on the record: "Default list for this item". */
  isDefault: id.optional(),
  /** A yes/no field on the lines: "Build inside" (absent = always opened). */
  explode: id.optional(),
  /** Rolled-up numbers, such as cost (BOM-3b). */
  rollUp: z
    .array(
      z.strictObject({
        label: z.string().min(1).max(60),
        leaf: z.union([
          z.strictObject({ lineField: id }),
          z.strictObject({ itemField: id }),
        ]),
        currency: z
          .string()
          .regex(/^[A-Z]{3}$/u)
          .optional(),
      }),
    )
    .max(4)
    .default([]),
});
export type DeclareStructure = z.infer<typeof DeclareStructureSchema>;

/** What the drafter reads (design §8). */
export const STRUCTURE_DRAFTER_GUIDANCE =
  'A parts list, recipe, kit or job template is a record type with a lines table. When a line can itself be another list of the same type, add an optional link on the lines to that same record type (addLink), then declareStructure: recordType, child (that link), quantity (a number field on the lines), and optionally batch (a number field on the record: how many one list makes), item (a line link to Item), makes (a record link to Item), isDefault (a yes/no on the record) and explode (a yes/no on the lines). Leave rollUp out.';

type Json = Record<string, unknown>;
const rowsOf = (value: unknown, key: string): Json[] =>
  value && typeof value === 'object' && Array.isArray((value as Json)[key])
    ? ((value as Json)[key] as unknown[]).filter(
        (row): row is Json => !!row && typeof row === 'object',
      )
    : [];
const targetOf = (value: unknown) =>
  value && typeof value === 'object'
    ? ((value as Json).targetId as string | undefined)
    : undefined;
const liveRow = (row: Json | undefined): row is Json =>
  row !== undefined && row.lifecycle !== 'retired';

export interface StructureChoice {
  readonly id: string;
  readonly label: string;
}

/** One record type the "Lines can contain another list" form offers. */
export interface StructureTarget {
  readonly entityId: string;
  readonly label: string;
  /** Its lines table's parent relation. */
  readonly lines: string;
  /** Optional links on the lines back to the same record type. */
  readonly children: readonly StructureChoice[];
  /** Number fields on the lines. */
  readonly quantities: readonly StructureChoice[];
  /** Number fields on the record. */
  readonly batches: readonly StructureChoice[];
  /** Links on the lines to an Item. */
  readonly items: readonly StructureChoice[];
  /** Links on the record to an Item ("This list makes"). */
  readonly makes: readonly StructureChoice[];
  /** Yes/no fields on the lines ("Build inside"). */
  readonly explodes: readonly StructureChoice[];
  /** Yes/no fields on the record ("Default list for this item"). */
  readonly defaults: readonly StructureChoice[];
  /**
   * The structure in force, when the type has one: the form starts from it
   * and a new draft replaces it (BOM-3a fix round, finding 2).
   */
  readonly current?: {
    readonly child: string;
    readonly quantity: string;
    readonly batch?: string;
    readonly item?: string;
    readonly makes?: string;
    readonly isDefault?: string;
    readonly explode?: string;
  };
}

/**
 * The record types a person can declare a structure on, from the definition:
 * a company-owned record type you built whose lines carry an optional link
 * back to it and a number field. A type that has one already is offered with
 * it (`current`), so what it says can be changed.
 */
export function structureTargets(definition: unknown): StructureTarget[] {
  const entities = rowsOf(definition, 'entities');
  const relations = rowsOf(definition, 'relations').filter(liveRow);
  const fields = rowsOf(definition, 'fields').filter(liveRow);
  const declared = new Map(
    rowsOf(definition, 'operations').flatMap((o) =>
      o.structure && liveRow(o)
        ? [[String((o.structure as Json).entity), o.structure as Json] as const]
        : [],
    ),
  );
  const yesNoFields = (owner: string) =>
    fields
      .filter(
        (f) =>
          targetOf(f.entity) === owner &&
          (f.fieldType as Json | undefined)?.kind === 'booleanFieldType',
      )
      .map((f) => ({ id: String(f.fieldId), label: String(f.label) }));
  const numbers = new Set([
    'integerFieldType',
    'exactDecimalFieldType',
    'quantityFieldType',
  ]);
  const numberFields = (owner: string) =>
    fields
      .filter(
        (f) =>
          targetOf(f.entity) === owner &&
          !f.numbering &&
          // A lines table's own line number (addLineTable) counts nothing.
          f.fieldId !== `${owner.replace(':entity.', ':field.')}_line_number` &&
          numbers.has(String((f.fieldType as Json | undefined)?.kind)),
      )
      .map((f) => ({ id: String(f.fieldId), label: String(f.label) }));
  const linkLabel = (relation: Json, lineEntity: string) => {
    const local = String(relation.relationId).split('.').at(-1) ?? '';
    const own = lineEntity.split('.').at(-1) ?? '';
    const words = local.startsWith(`${own}_`)
      ? local.slice(own.length + 1)
      : local;
    const text = words.replaceAll('_', ' ');
    return text.charAt(0).toUpperCase() + text.slice(1);
  };
  return entities.flatMap((entity) => {
    const entityId = String(entity.entityId);
    if (
      !liveRow(entity) ||
      entity.companyOwnership !== 'entityOwned' ||
      !(entityId.split(':')[1] ?? '').startsWith('entity.custom_')
    )
      return [];
    const parent = relations.find(
      (r) =>
        r.ownership === 'parentScopedChild' &&
        targetOf(r.targetEntity) === entityId,
    );
    if (!parent) return [];
    const lineEntity = String(targetOf(parent.sourceEntity));
    const links = relations.filter(
      (r) =>
        r.ownership === 'reference' && targetOf(r.sourceEntity) === lineEntity,
    );
    const children = links
      .filter((r) => targetOf(r.targetEntity) === entityId && !mustBeGiven(r))
      .map((r) => ({
        id: String(r.relationId),
        label: linkLabel(r, lineEntity),
      }));
    const quantities = numberFields(lineEntity);
    if (!children.length || !quantities.length) return [];
    const itemLinks = (source: string, own: string) =>
      relations
        .filter(
          (r) =>
            r.ownership === 'reference' &&
            targetOf(r.sourceEntity) === source &&
            String(targetOf(r.targetEntity)).endsWith(':entity.item'),
        )
        .map((r) => ({ id: String(r.relationId), label: linkLabel(r, own) }));
    const binding = declared.get(entityId);
    const current = binding
      ? Object.fromEntries(
          (
            [
              'child',
              'quantity',
              'batch',
              'item',
              'makes',
              'isDefault',
              'explode',
            ] as const
          ).flatMap((key) =>
            typeof binding[key] === 'string' ? [[key, binding[key]]] : [],
          ),
        )
      : undefined;
    return [
      {
        entityId,
        label: String(entity.label),
        lines: String(parent.relationId),
        children,
        quantities,
        batches: numberFields(entityId),
        items: itemLinks(lineEntity, lineEntity),
        makes: itemLinks(entityId, entityId),
        explodes: yesNoFields(lineEntity),
        defaults: yesNoFields(entityId),
        ...(current
          ? {
              current: current as unknown as NonNullable<
                StructureTarget['current']
              >,
            }
          : {}),
      },
    ];
  });
}
