import { CanonicalIdSchema } from '@north-star/canonical-model';
import {
  filledAmountProblem,
  lineFillGuardedFields,
} from '../../canonical-model/src/line-fill.js';
import { costsOf } from '../../canonical-model/src/role-reads.js';
import { z } from 'zod';
import { BroughtButtonSchema } from '../../canonical-model/src/popup-actions.js';

/**
 * BOM-1: "Fill lines from a linked record" (`declareLineFill`,
 * `docs/design-notes/BOM-PLANNING.md` §3, block B1). One generic member over
 * the X29 line fill the runtime already serves (`lineFills`, X29-S1): a
 * record type you built fills its lines from the lines of the record one of
 * its links names, each multiplied number scaled by the record's quantity
 * divided by the source's batch, exactly, rounded once half-up.
 *
 * One level. BOM-2 adds `mode: 'append'` and `round: 'up'` (binding keys
 * `mode`, `round`, `offset` at rung 112); left at their defaults they write
 * no key, so such a fill stays byte-identical to the same fill written by
 * hand (design read, amendment 4). `depth` arrives with BOM-4.
 *
 * The member names no operation ID: the fill's ID is derived from its link
 * and recorded once, before the change is saved (`ids`), as
 * `declareDocumentGeneration` does. Its permission is the record type's own
 * edit permission, which the compiler binds.
 */
const id = CanonicalIdSchema;

export const RecordedLineFillIdsSchema = z.strictObject({
  /** `<record type local>_fill_<link local without the record type's>`. */
  fillId: id,
});
export type RecordedLineFillIds = z.infer<typeof RecordedLineFillIdsSchema>;

export const DeclareLineFillSchema = z.strictObject({
  kind: z.literal('declareLineFill'),
  schemaVersion: z.literal('v6'),
  /** The record being filled: a company-owned record type you built. */
  recordType: id,
  /** Its lines table (the line table's parent relation). */
  lines: id,
  /** A link on the record type to the record type lines are copied from. */
  sourceLink: id,
  /** That record type's lines table (its parent relation). */
  sourceLines: id,
  /** A number field on the record: how many to make. */
  quantity: id,
  /** A number field on the source: how many one source makes (absent = 1). */
  batch: id.optional(),
  /** Source line field or link -> target line field or link. */
  map: z
    .array(z.strictObject({ from: id, to: id, scaled: z.boolean() }))
    .min(1)
    .max(24),
  /** The record's lifecycle states in which the button is offered. */
  states: z.array(id).min(1).max(12),
  /**
   * BOM-2: `append` adds after the record's lines (its copied line number
   * continues after the last one); the same source is not added twice until
   * it changes. Absent or `emptyOnly`: only a record with no filled lines.
   */
  mode: z.enum(['emptyOnly', 'append']).optional(),
  /** BOM-2: `up` rounds away from zero once (whole bolts); absent: half-up. */
  round: z.enum(['halfUp', 'up']).optional(),
  /** JOB-GAPS-276: amounts, copied where both sides have the same currency. */
  amounts: z
    .array(z.strictObject({ from: id, to: id }))
    .min(1)
    .max(24)
    .optional(),
  /** Recorded once before the change is saved; never authored. */
  ids: RecordedLineFillIdsSchema.optional(),
  /** Written when the change is drafted, never by its author: the buttons it
   * brings (BUTTON-ACTS-1). None stored, none written. */
  buttons: z.array(BroughtButtonSchema).max(24).optional(),
});
export type DeclareLineFill = z.infer<typeof DeclareLineFillSchema>;

/** The IDs are the server's, assigned when the change is saved. */
export const LINE_FILL_IDS_ASSIGNED =
  'Fill IDs are assigned when the change is saved.';

function parts(canonicalId: string) {
  const [namespace = '', rest = ''] = canonicalId.split(':');
  return { namespace, local: rest.split('.').slice(1).join('.') };
}

/**
 * The fill's operation ID: the record type's local, `_fill_`, then the
 * link's local without the record type's own prefix (`addLink` names a link
 * `<record type local>_<label>`). One fill per link, so two fills of one
 * record type never share an ID.
 */
export function deriveLineFillIds(
  patch: Pick<DeclareLineFill, 'recordType' | 'sourceLink'>,
): RecordedLineFillIds {
  const { namespace, local: host } = parts(patch.recordType);
  const link = parts(patch.sourceLink).local;
  const tail = (
    link.startsWith(host + '_') ? link.slice(host.length + 1) : link
  )
    .replace(/^custom_/u, '')
    .slice(0, 40)
    .replace(/_+$/u, '');
  return RecordedLineFillIdsSchema.parse({
    fillId: `${namespace}:operation.${host}_fill_${tail}`,
  });
}

/** Bind the IDs once, before persistence (replay parses them verbatim). */
export function recordLineFillIds(patch: DeclareLineFill): DeclareLineFill {
  return patch.ids ? patch : { ...patch, ids: deriveLineFillIds(patch) };
}

/** An authored member (drafter, screen, HTTP) never carries `ids`. */
export function authoredLineFillIdsProblem(patch: {
  readonly kind: string;
  readonly patches?: readonly { readonly kind: string }[];
}): string | null {
  const members = patch.kind === 'changeSet' ? (patch.patches ?? []) : [patch];
  return members.some(
    (member) =>
      member.kind === 'declareLineFill' &&
      (member as { ids?: unknown }).ids !== undefined,
  )
    ? LINE_FILL_IDS_ASSIGNED
    : null;
}

/** Refusal sentences (design §3.4), each said once here. */
export const LINE_FILL_SENTENCES = Object.freeze({
  recordType:
    'Fill works between record types you built: choose one that belongs to one company.',
  isLineTable: 'Choose the record type itself, not its lines.',
  lines: 'Choose a lines table of this record type.',
  sourceLink:
    'Choose a link on this record type to another record type you built, the one lines are copied from.',
  sourceShared:
    'Fill copies from a record type that belongs to one company: choose a link to one.',
  sourceLines: 'Choose a lines table of the record type lines are copied from.',
  quantity: 'Choose a number field on this record type for how many to make.',
  batch:
    'Choose a number field on the record lines are copied from for how many it makes.',
  unit: 'The quantity and the batch must be in the same unit.',
  map: 'Each copied field needs a field of the same kind on the lines being filled, and a copied link a link to the same record type. Only numbers can be multiplied.',
  mapTwice: 'Each field on the lines being filled can be filled once.',
  lineNumber: 'A line number is copied as it is, never multiplied.',
  unwritable:
    'Fill cannot write a money, calculated, total, roll-up, tax or measured field, nor copy from a measured one: leave it out.',
  // JOB-GAPS-276: an amount, copied where both sides have the same currency.
  amountIntoNumber:
    'An amount in a currency is copied only into another amount in a currency, never into a plain number or from one.',
  amountDecimals:
    'The amount on the lines being filled keeps fewer digits than the one it is copied from.',
  amountRequired:
    'In another currency the amount stays empty, so it must be a field that may be empty: make it optional, or leave it out.',
  amountStarts:
    'That amount already has a starting value of its own: take that off, or leave the amount out here.',
  lifecycle:
    'Fill is offered in states of a lifecycle: give this record type one first.',
  states: 'Choose states of this record type’s lifecycle.',
  appendLineNumber:
    'When lines are added after existing ones, the line number is copied and continues after the last one: it cannot be multiplied.',
  duplicate:
    'This link already fills lines. Change that fill instead of adding another.',
  catalog: 'The recorded fill ID does not match this link.',
});

/** What the Customize screen offers: a record type, its lines and a link to fill from. */
export interface LineFillOffer {
  readonly key: string;
  readonly recordType: string;
  readonly recordLabel: string;
  readonly lines: string;
  readonly sourceLink: string;
  readonly sourceLabel: string;
  readonly sourceLines: string;
  readonly quantities: readonly FillChoice[];
  readonly batches: readonly FillChoice[];
  readonly states: readonly FillChoice[];
  /** Same-named fields and links of the two line tables. */
  readonly pairs: readonly (FillChoice & {
    readonly from: string;
    readonly number: boolean;
    /** JOB-GAPS-276: an amount, copied where the currency is the same. */
    readonly amount?: true;
    /** That amount is made of what an item costs (`FILL_COST_WORDS`). */
    readonly cost?: true;
  })[];
}
export interface FillChoice {
  readonly id: string;
  readonly label: string;
}

type Row = Record<string, unknown>;
interface Catalog {
  readonly entities: readonly Row[];
  readonly relations: readonly Row[];
  readonly fields: readonly Row[];
  readonly stateMachines: readonly Row[];
  readonly lineFills?: readonly Row[];
}
const live = (row: Row | undefined): row is Row =>
  row !== undefined && row.lifecycle !== 'retired';
const targetOf = (value: unknown) =>
  value && typeof value === 'object'
    ? String((value as Row).targetId)
    : undefined;
const NUMBER_KINDS: ReadonlySet<unknown> = new Set([
  'integerFieldType',
  'exactDecimalFieldType',
  'quantityFieldType',
]);
const COPY_KINDS: ReadonlySet<unknown> = new Set([
  ...NUMBER_KINDS,
  'textFieldType',
  'booleanFieldType',
  'dateFieldType',
]);

/** A field's kind and unit, as the binder compares them. */
export function fieldShape(field: Row): { kind: string; unit: string | null } {
  const type = field.fieldType as Row | undefined;
  const kind = String(type?.kind ?? '');
  return {
    kind,
    unit:
      kind === 'quantityFieldType' ? (targetOf(type?.baseUnit) ?? null) : null,
  };
}
export const isNumberField = (field: Row) =>
  NUMBER_KINDS.has(fieldShape(field).kind);

/** The required "Line number" every Customize line table gets (`addLineTable`). */
export const isLineNumberField = (fieldId: string, lineEntity: string) =>
  fieldId === lineEntity.replace(':entity.', ':field.') + '_line_number';

/**
 * The fields the binder refuses as a fill's target (money, derived,
 * calculated, totals, roll-ups, tax, open items) or as either end of a pair
 * (measured): its own sets, read over the authored definition. A state
 * field is derived at normalization, never authored, so never offered.
 */
export function lineFillGuarded(definition: object): {
  readonly unwritable: (fieldId: string) => boolean;
  readonly measured: (fieldId: string) => boolean;
  /** Nobody fills it in: it is worked out, or written by the system. */
  readonly workedOut: (fieldId: string) => boolean;
  /** An amount in a currency: it has rules of its own (`amountProblem`). */
  readonly amount: (fieldId: string) => boolean;
  readonly amountProblem: (
    from: Row,
    to: Row,
  ) => ReturnType<typeof filledAmountProblem>;
} {
  const whole = { ...definition, stateMachines: [] } as never;
  const sets = lineFillGuardedFields(whole);
  return {
    workedOut: (fieldId) => sets.workedOutIds.has(fieldId),
    amount: (fieldId) => sets.money.has(fieldId),
    amountProblem: (from, to) =>
      filledAmountProblem(whole, from as never, to as never),
    unwritable: (fieldId) =>
      sets.protectedIds.has(fieldId) || sets.measuredFields.has(fieldId),
    measured: (fieldId) => sets.measuredFields.has(fieldId),
  };
}

/**
 * A line link's own name: its relation local without its line table's
 * (`addLink` names a link `<entity local>_<label slug>`).
 */
export function lineLinkName(relationId: string, lineEntity: string) {
  const link = parts(relationId).local,
    owner = parts(lineEntity).local;
  return link.startsWith(owner + '_') ? link.slice(owner.length + 1) : null;
}

/** The line table a record type's parent relation scopes, if it is one. */
export function lineTableOf(
  source: Pick<Catalog, 'relations' | 'entities'>,
  relationId: string,
  header: string,
): string | null {
  const relation = source.relations.find((r) => r.relationId === relationId);
  if (
    !live(relation) ||
    relation.ownership !== 'parentScopedChild' ||
    targetOf(relation.targetEntity) !== header
  )
    return null;
  const line = targetOf(relation.sourceEntity)!;
  return live(source.entities.find((e) => e.entityId === line)) ? line : null;
}

/** Offers for "Fill lines from a linked record", from a definition. */
export function lineFillOffers(source: Catalog): LineFillOffer[] {
  const tenant = (entityId: string) =>
    (entityId.split(':')[1] ?? '').split('.')[1]?.startsWith('custom_') ??
    false;
  const isLine = (entityId: string) =>
    source.relations.some(
      (r) =>
        live(r) &&
        r.ownership === 'parentScopedChild' &&
        targetOf(r.sourceEntity) === entityId,
    );
  const label = (rows: readonly Row[], key: string, value: string) =>
    String(rows.find((r) => r[key] === value)?.label ?? value);
  const linesOf = (header: string) =>
    source.relations.filter(
      (r) =>
        live(r) &&
        r.ownership === 'parentScopedChild' &&
        targetOf(r.targetEntity) === header,
    );
  const fieldsOf = (entity: string) =>
    source.fields.filter(
      (f) => live(f) && targetOf(f.entity) === entity && !f.numbering,
    );
  const linksOf = (entity: string) =>
    source.relations.filter(
      (r) =>
        live(r) &&
        r.ownership === 'reference' &&
        targetOf(r.sourceEntity) === entity,
    );
  const choice = (row: Row, key: string): FillChoice => ({
    id: String(row[key]),
    label: String(row.label ?? row[key]),
  });
  const taken = new Set(
    (source.lineFills ?? []).map((fill) => String(fill.sourceLink)),
  );
  const guarded = lineFillGuarded(source);
  const costs = costsOf(source);
  const offers: LineFillOffer[] = [];
  for (const entity of source.entities) {
    const recordType = String(entity.entityId);
    if (
      !live(entity) ||
      !tenant(recordType) ||
      entity.companyOwnership !== 'entityOwned' ||
      isLine(recordType)
    )
      continue;
    const machine = source.stateMachines.find(
      (m) => live(m) && targetOf(m.entity) === recordType,
    );
    const quantities = fieldsOf(recordType).filter(isNumberField);
    if (!machine || !quantities.length) continue;
    for (const link of linksOf(recordType)) {
      const from = targetOf(link.targetEntity)!;
      if (
        taken.has(String(link.relationId)) ||
        !tenant(from) ||
        source.entities.find((e) => e.entityId === from)?.companyOwnership !==
          'entityOwned' ||
        isLine(from) ||
        from === recordType
      )
        continue;
      for (const sourceLines of linesOf(from))
        for (const lines of linesOf(recordType)) {
          const sourceLine = targetOf(sourceLines.sourceEntity)!;
          const targetLine = targetOf(lines.sourceEntity)!;
          const pairs: LineFillOffer['pairs'][number][] = [];
          for (const to of fieldsOf(targetLine)) {
            if (guarded.amount(String(to.fieldId))) {
              const price = fieldsOf(sourceLine).find(
                (f) =>
                  String(f.label).toLowerCase() ===
                    String(to.label).toLowerCase() &&
                  guarded.amountProblem(f, to) === null,
              );
              if (price)
                pairs.push({
                  ...choice(to, 'fieldId'),
                  from: String(price.fieldId),
                  number: false,
                  amount: true,
                  ...(costs.has(String(price.fieldId)) && { cost: true }),
                });
              continue;
            }
            if (guarded.unwritable(String(to.fieldId))) continue;
            const match = fieldsOf(sourceLine).find(
              (f) =>
                !guarded.measured(String(f.fieldId)) &&
                !guarded.amount(String(f.fieldId)) &&
                String(f.label).toLowerCase() ===
                  String(to.label).toLowerCase() &&
                fieldShape(f).kind === fieldShape(to).kind &&
                fieldShape(f).unit === fieldShape(to).unit &&
                COPY_KINDS.has(fieldShape(f).kind),
            );
            if (match)
              pairs.push({
                ...choice(to, 'fieldId'),
                from: String(match.fieldId),
                // A line number is copied, never multiplied (BOM-1 review 1).
                number:
                  isNumberField(to) &&
                  !isLineNumberField(String(to.fieldId), targetLine),
              });
          }
          // Links pair by their own name, as fields pair by label, and only
          // when exactly one source link has it (BOM-1 review 2).
          for (const to of linksOf(targetLine)) {
            const name = lineLinkName(String(to.relationId), targetLine);
            const matches = linksOf(sourceLine).filter(
              (r) =>
                name !== null &&
                lineLinkName(String(r.relationId), sourceLine) === name &&
                targetOf(r.targetEntity) === targetOf(to.targetEntity),
            );
            if (matches.length === 1)
              pairs.push({
                id: String(to.relationId),
                // The target link's own name, as `addLink` slugged its label.
                label:
                  name!.charAt(0).toUpperCase() +
                  name!.slice(1).replace(/_/gu, ' '),
                from: String(matches[0]!.relationId),
                number: false,
              });
          }
          if (!pairs.some((pair) => !pair.amount)) continue;
          offers.push({
            key: `${String(link.relationId)} ${String(lines.relationId)} ${String(sourceLines.relationId)}`,
            recordType,
            recordLabel: String(entity.label),
            lines: String(lines.relationId),
            sourceLink: String(link.relationId),
            sourceLabel: label(source.entities, 'entityId', from),
            sourceLines: String(sourceLines.relationId),
            quantities: quantities.map((f) => choice(f, 'fieldId')),
            batches: fieldsOf(from)
              .filter(isNumberField)
              .map((f) => choice(f, 'fieldId')),
            states: (machine.states as Row[]).map((s) => choice(s, 'stateId')),
            pairs,
          });
        }
    }
  }
  return offers;
}

/** JOB-GAPS-276: said on the form, in the preview and to the approver. */
export const FILL_COST_WORDS = (label: string, recordLabel: string) =>
  `“${label}” is made of what an item costs. Once this is live, “${label}” on every line of a ${recordLabel}, also where a person typed it, is hidden from people who may not see costs.`;

/** The preview, in plain words (design §3, §13). */
export function lineFillSentences(input: {
  readonly recordLabel: string;
  readonly sourceLabel: string;
  readonly quantityLabel: string;
  readonly batchLabel: string | null;
  readonly copied: readonly string[];
  readonly multiplied: readonly string[];
  /** JOB-GAPS-276: amounts, copied where the currency is the same. */
  readonly amounts?: readonly string[];
  /** Those of them that are made of a cost. */
  readonly costs?: readonly string[];
  readonly stateLabels: readonly string[];
  /** BOM-2: added after the record's lines, not only into an empty record. */
  readonly append?: boolean;
  /** BOM-2: rounded up to whole units (away from zero) instead of half-up. */
  readonly roundUp?: boolean;
}): string[] {
  const scale = input.batchLabel
    ? `“${input.quantityLabel}” ÷ the ${input.sourceLabel}’s “${input.batchLabel}”`
    : `“${input.quantityLabel}”`;
  const states = input.stateLabels.map((s) => `“${s}”`).join(' or ');
  return [
    input.append
      ? `A ${input.recordLabel} in ${states} can add the lines of its ${input.sourceLabel} after the lines it already has. The same ${input.sourceLabel} cannot be added twice until it changes.`
      : `A ${input.recordLabel} in ${states} with no filled lines can fill its lines from the lines of its ${input.sourceLabel}.`,
    ...(input.multiplied.length
      ? [
          `${input.multiplied.map((s) => `“${s}”`).join(', ')} ${input.multiplied.length === 1 ? 'is' : 'are'} multiplied by ${scale}, exactly, ${input.roundUp ? 'rounded up once to whole units (away from zero)' : 'rounded once'}.`,
        ]
      : []),
    ...(input.copied.length
      ? [
          `${input.copied.map((s) => `“${s}”`).join(', ')} ${input.copied.length === 1 ? 'is' : 'are'} copied as they are.`,
        ]
      : []),
    ...(input.amounts?.length
      ? [
          `${input.amounts.map((s) => `“${s}”`).join(', ')} ${input.amounts.length === 1 ? 'is an amount' : 'are amounts'}: copied as it stands, never multiplied, and only where both sides have the same currency. In another currency, or without one, it is left empty and the person is told; nothing is converted. Whoever may not see it adds the lines without it.`,
        ]
      : []),
    ...(input.costs ?? []).map((one) =>
      FILL_COST_WORDS(one, input.recordLabel),
    ),
    `A person reviews the lines before they are added. The filled lines are a copy: changing the ${input.sourceLabel} later does not change them.`,
  ];
}
