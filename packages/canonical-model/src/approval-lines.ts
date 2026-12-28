/**
 * BILL-CONTROL-1: an approval that is asked because of a line. A figure of each
 * line of the record stands against a figure of the record that line names, one
 * or two links away: a price against the agreed price, a quantity against what
 * was ordered or what came. Over it by more than a percentage, or by more than
 * an amount, the action waits for somebody to let it through with a reason.
 *
 * Nothing here knows a type of document. The company chooses the lines, the
 * figures, the links and the limits; both sides are read from stored rows, and
 * the comparison is exact, never a float.
 */
import { z } from 'zod';

import {
  active,
  recordGetOf,
  rows,
  stateFieldIdOf,
  target,
  type Json,
} from './record-fact.js';

// The language schemas import this file, so it declares its own ID shape.
const id = z
  .string()
  .min(5)
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );
/** "5", "2.5": how far above, in percent. */
export const LINE_LIMIT_PERCENT = /^(?:0|[1-9]\d{0,2})(?:\.\d{1,4})?$/u;
/** "0.50", "3": how far above, in what the figure is counted in. */
export const LINE_LIMIT_AMOUNT = /^(?:0|[1-9]\d{0,14})(?:\.\d{1,6})?$/u;
export const MAX_LINE_LIMITS = 4;

const limits = {
  /** Over when it is above by more than this part of it. */
  percent: z.string().regex(LINE_LIMIT_PERCENT).optional(),
  /** Over when it is above by more than this much. */
  amount: z.string().regex(LINE_LIMIT_AMOUNT).optional(),
};

/** One comparison, as the design keeps it. */
export const LineLimitSchema = z
  .strictObject({
    /** A number or an amount of the lines. */
    fieldId: id,
    /** The line's link to the other record, and that one's link to a third. */
    through: z.array(id).min(1).max(2),
    /** The number or amount there. */
    againstFieldId: id,
    ...limits,
    /** All lines that name the same record count together, also those of other
     * records of this type, so two halves are never more than the whole. */
    together: z.literal(true).optional(),
    /** A line that names no such record asks for the yes too; absent, there is
     * nothing to compare it with and it goes through. */
    whenNone: z.literal('ask').optional(),
    /** The unit of each side, a text beside its figure, where the design does
     * not say it already (`unitOf`). */
    unitFieldId: id.optional(),
    againstUnitFieldId: id.optional(),
  })
  .refine(
    ({ percent, amount }) => percent !== undefined || amount !== undefined,
    { message: 'a limit is a percentage, an amount, or both' },
  );
export type LineLimit = z.infer<typeof LineLimitSchema>;

const currency = z.union([
  z.strictObject({ code: z.string().regex(/^[A-Z]{3}$/u) }),
  /** A field of the row itself, or of the record its link names. */
  z.strictObject({ fieldId: id, via: id.optional() }),
]);
export type LineCurrency = z.infer<typeof currency>;

/** A unit the design fixes, or the text field of the row that names it. */
const unit = z.union([
  z.strictObject({ code: z.string().min(1).max(180) }),
  z.strictObject({ fieldId: id }),
]);
export type LineUnit = z.infer<typeof unit>;

export const CompiledLineLimit = z.strictObject({
  fieldId: id,
  label: z.string().min(1).max(120),
  through: z
    .array(z.strictObject({ relationId: id, entityId: id }))
    .min(1)
    .max(2),
  againstFieldId: id,
  againstLabel: z.string().min(1).max(260),
  ...limits,
  together: z.literal(true).optional(),
  whenNone: z.literal('ask').optional(),
  /** Present on both sides, or on neither: then both are plain numbers. */
  currency: z.strictObject({ own: currency, theirs: currency }).optional(),
  /** Absent: neither side has a unit. One side alone: nothing can be compared
   * without a person, so each line asks. */
  units: z
    .strictObject({ own: unit.optional(), theirs: unit.optional() })
    .optional(),
});
export type CompiledLineLimit = z.infer<typeof CompiledLineLimit>;

export const CompiledApprovalLines = z.strictObject({
  relationId: id,
  entityId: id,
  /** What names a line in words. */
  numberFieldId: id.optional(),
  titleFieldId: id.optional(),
  /** The stage of the record, and those in which its lines do not count. */
  stateFieldId: id,
  notCounted: z.array(id).max(30),
  checks: z.array(CompiledLineLimit).min(1).max(MAX_LINE_LIMITS),
  /** Whoever is shown the figures may read every one of these. */
  reads: z
    .array(z.strictObject({ entityId: id, queryId: id }))
    .min(2)
    .max(1 + 2 * MAX_LINE_LIMITS + 4),
});
export type CompiledApprovalLines = z.infer<typeof CompiledApprovalLines>;

/** One line that is over, with both figures, as it is stored and shown. */
export interface LineOver {
  readonly lineId: string;
  /** "3 Bearing". */
  readonly line: string;
  readonly what: string;
  /** Null: the line has none. */
  readonly value: string | null;
  readonly against: string;
  /** Null: it names no such record, or that one has no such figure. */
  readonly limit: string | null;
  readonly currency: string | null;
  readonly theirCurrency: string | null;
  /** Both present where units are compared; null: none is filled in. */
  readonly unit?: string | null;
  readonly theirUnit?: string | null;
  /** The figure is what all lines that name the same record add up to. */
  readonly together?: true;
}

const NUMBERS = [
  'exactDecimalFieldType',
  'moneyFieldType',
  'quantityFieldType',
];
const kindOf = (field: Json) => (field.fieldType as Json | undefined)?.kind;

const labelOf = (revision: unknown, entityId: string) =>
  String(
    rows(revision, 'entities').find((e) => e.entityId === entityId)?.label ??
      entityId,
  );

/** The stored numbers of a record type. A total of its page is no column. */
function numbersOf(revision: unknown, entityId: string): Json[] {
  const worked = new Set(
    [...rows(revision, 'rollups'), ...rows(revision, 'derivedTotals')].map(
      (one) => one.fieldId,
    ),
  );
  return rows(revision, 'fields').filter(
    (field) =>
      active(field) &&
      target(field.entity) === entityId &&
      NUMBERS.includes(String(kindOf(field))) &&
      !worked.has(field.fieldId) &&
      !String(field.fieldId).endsWith('_line_number'),
  );
}

/** In which currency a stored amount is, as the design says it. */
function currencyOf(
  revision: unknown,
  entityId: string,
  field: Json,
): LineCurrency | null {
  const type = field.fieldType as Json | undefined;
  if (typeof type?.currencyCode === 'string')
    return { code: type.currencyCode };
  const source = rows(revision, 'entities').find(
    (e) => e.entityId === entityId,
  )?.reportSource;
  const declared = rows(source, 'amounts').find(
    (one) => one.fieldId === field.fieldId,
  )?.currency as Json | undefined;
  if (typeof declared?.currencyCode === 'string')
    return { code: declared.currencyCode };
  if (typeof declared?.fieldId !== 'string') return null;
  const via = Array.isArray(declared.via) ? declared.via : [];
  return via.length > 1
    ? null
    : {
        fieldId: declared.fieldId,
        ...(via.length ? { via: String(via[0]) } : {}),
      };
}

/** Each figure and the field that names its unit, as a declaration pairs them. */
const FIGURES_WITH_UNIT = [
  'quantityFieldId',
  'unitPriceFieldId',
  'unitCostFieldId',
  'fieldId',
] as const;
function pairedUnit(
  value: unknown,
  fieldId: string,
  outer?: unknown,
): string | undefined {
  if (typeof value !== 'object' || value === null) return undefined;
  if (Array.isArray(value)) {
    for (const one of value) {
      const found = pairedUnit(one, fieldId, outer);
      if (found) return found;
    }
    return undefined;
  }
  const row = value as Json;
  // A price that is looked up stands beside its declaration, not in it.
  const of = typeof row.fieldId === 'string' ? row.fieldId : outer;
  if (
    typeof row.unitFieldId === 'string' &&
    (of === fieldId || FIGURES_WITH_UNIT.some((key) => row[key] === fieldId))
  )
    return row.unitFieldId;
  for (const one of Object.values(row)) {
    const found = pairedUnit(one, fieldId, of);
    if (found) return found;
  }
  return undefined;
}

/** In which unit a figure is, as the design says it: its type, a quantity that
 * is entered in several units, stock, or a match of prices. */
function unitOf(revision: unknown, field: Json): LineUnit | null {
  const fixed = target((field.fieldType as Json | undefined)?.baseUnit);
  if (fixed) return { code: fixed };
  const fieldId = String(field.fieldId);
  const from = revision as Json;
  for (const entry of rows(revision, 'quantityEntries')) {
    const price = entry.price as Json | undefined;
    if (entry.fieldId === fieldId || price?.fieldId === fieldId)
      return { fieldId: String(entry.baseCodeId) };
    if (entry.enteredFieldId === fieldId || price?.enteredFieldId === fieldId)
      return { fieldId: String(entry.enteredCodeId) };
  }
  for (const operation of rows(revision, 'operations').filter(active)) {
    const stock = (operation.lineStock as Json | undefined)?.host as
      Json | undefined;
    if (stock?.quantity === fieldId && typeof stock.unit === 'string')
      return { fieldId: stock.unit };
    const roles = (operation.documentPosting as Json | undefined)?.roles as
      Json | undefined;
    if (
      typeof roles?.unit === 'string' &&
      (roles.quantity === fieldId || roles.unitCost === fieldId)
    )
      return { fieldId: roles.unit };
  }
  const paired = pairedUnit(
    [from.documentMatches, from.resolvedValues, from.orderedCosts],
    fieldId,
  );
  return paired ? { fieldId: paired } : null;
}

/** The texts of a record type, one of which may name a unit. */
const textsOf = (revision: unknown, entityId: string) =>
  rows(revision, 'fields')
    .filter(
      (field) =>
        active(field) &&
        target(field.entity) === entityId &&
        kindOf(field) === 'textFieldType',
    )
    .map((field) => ({
      fieldId: String(field.fieldId),
      label: String(field.label),
    }));

/** The single links a row of this type has to a record of another. */
const linksOf = (revision: unknown, entityId: string): Json[] =>
  rows(revision, 'relations').filter(
    (r) =>
      active(r) &&
      r.ownership !== 'parentScopedChild' &&
      r.cardinality === 'manyToOne' &&
      target(r.sourceEntity) === entityId &&
      recordGetOf(revision, target(r.targetEntity)),
  );

export interface LineLimitOffer {
  readonly relationId: string;
  readonly label: string;
  readonly figures: readonly {
    readonly fieldId: string;
    readonly label: string;
    /** An amount in a currency, so a price and no quantity. */
    readonly money?: true;
    /** The design says its unit already. */
    readonly unit?: true;
  }[];
  /** The texts of the lines: one may be the unit of a figure. */
  readonly units: readonly {
    readonly fieldId: string;
    readonly label: string;
  }[];
  readonly against: readonly {
    readonly through: readonly string[];
    readonly fieldId: string;
    /** "Order lines: Unit price". */
    readonly label: string;
    readonly unit?: true;
  }[];
  readonly againstUnits: readonly {
    readonly through: readonly string[];
    readonly fieldId: string;
    readonly label: string;
  }[];
}

/** What a company can compare the lines of a record type with. */
export function lineLimitOffers(
  revision: unknown,
  entityId: string,
): readonly LineLimitOffer[] {
  return rows(revision, 'relations').flatMap((parent) => {
    if (
      !active(parent) ||
      parent.ownership !== 'parentScopedChild' ||
      target(parent.targetEntity) !== entityId
    )
      return [];
    const lines = target(parent.sourceEntity);
    const figures = numbersOf(revision, lines).map((field) => ({
      fieldId: String(field.fieldId),
      label: String(field.label),
      ...(currencyOf(revision, lines, field) ? { money: true as const } : {}),
      ...(unitOf(revision, field) ? { unit: true as const } : {}),
    }));
    const named = linksOf(revision, lines).flatMap((first) => {
      const near = target(first.targetEntity);
      return [
        { through: [String(first.relationId)], type: near },
        ...linksOf(revision, near)
          .filter(({ targetEntity }) => target(targetEntity) !== lines)
          .map((second) => ({
            through: [String(first.relationId), String(second.relationId)],
            type: target(second.targetEntity),
          })),
      ];
    });
    const against = named.flatMap(({ through, type }) =>
      numbersOf(revision, type).map((field) => ({
        through,
        fieldId: String(field.fieldId),
        label: `${labelOf(revision, type)}: ${String(field.label)}`,
        ...(unitOf(revision, field) ? { unit: true as const } : {}),
      })),
    );
    return recordGetOf(revision, lines) && figures.length && against.length
      ? [
          {
            relationId: String(parent.relationId),
            label: labelOf(revision, lines),
            figures,
            units: textsOf(revision, lines),
            against,
            againstUnits: named.flatMap(({ through, type }) =>
              textsOf(revision, type).map(({ fieldId, label }) => ({
                through,
                fieldId,
                label: `${labelOf(revision, type)}: ${label}`,
              })),
            ),
          },
        ]
      : [];
  });
}

/** Whether the units an author named stand where their figures do. */
export const unitsStand = (
  offer: LineLimitOffer,
  check: Pick<LineLimit, 'unitFieldId' | 'againstUnitFieldId' | 'through'>,
): boolean =>
  (check.unitFieldId === undefined ||
    offer.units.some(({ fieldId }) => fieldId === check.unitFieldId)) &&
  (check.againstUnitFieldId === undefined ||
    offer.againstUnits.some(
      (one) =>
        one.fieldId === check.againstUnitFieldId &&
        one.through.join() === check.through.join(),
    ));

export interface DeclaredApprovalLines {
  readonly relationId: string;
  readonly checks: readonly LineLimit[];
}

/** The compiled comparisons, or why they cannot be made. */
export function compiledApprovalLines(
  revision: unknown,
  entityId: string,
  declared: DeclaredApprovalLines,
  /** The stage the action starts from: a draft of somebody else counts not. */
  fromStateId: string,
): CompiledApprovalLines | { readonly rule: string } {
  const offer = lineLimitOffers(revision, entityId).find(
    (one) => one.relationId === declared.relationId,
  );
  const machine = rows(revision, 'stateMachines').find(
    (m) => active(m) && target(m.entity) === entityId,
  );
  const get = recordGetOf(revision, entityId);
  if (!offer || !machine || !get)
    return {
      rule: 'The lines an approval compares are a line table of the record itself, and their record is one a person can read.',
    };
  const lines = target(
    rows(revision, 'relations').find(
      (r) => r.relationId === declared.relationId,
    )!.sourceEntity,
  );
  const reads = new Map<string, string>([
    [entityId, String(get.queryId)],
    [lines, String(recordGetOf(revision, lines)!.queryId)],
  ]);
  const fieldOf = (fieldId: string) =>
    rows(revision, 'fields').find((f) => f.fieldId === fieldId)!;
  const checks: CompiledLineLimit[] = [];
  const said = new Set<string>();
  for (const check of declared.checks) {
    const figure = offer.figures.find((one) => one.fieldId === check.fieldId);
    const against = offer.against.find(
      (one) =>
        one.fieldId === check.againstFieldId &&
        one.through.join() === check.through.join(),
    );
    if (!figure || !against)
      return {
        rule: 'Compare a number of the lines with a number of a record they name, by one of their own links or a link of that record.',
      };
    const key = JSON.stringify([
      check.fieldId,
      check.through,
      check.againstFieldId,
    ]);
    if (said.has(key))
      return { rule: 'Say one limit for the same two figures, not two.' };
    said.add(key);
    const through = check.through.map((relationId) => ({
      relationId,
      entityId: target(
        rows(revision, 'relations').find((r) => r.relationId === relationId)!
          .targetEntity,
      ),
    }));
    for (const step of through)
      reads.set(
        step.entityId,
        String(recordGetOf(revision, step.entityId)!.queryId),
      );
    const units = unitsOf(revision, check);
    const own = currencyOf(revision, lines, fieldOf(check.fieldId));
    const theirs = currencyOf(
      revision,
      through.at(-1)!.entityId,
      fieldOf(check.againstFieldId),
    );
    if (!unitsStand(offer, check))
      return {
        rule: 'A unit is a text of the same line, or of the record it is compared with.',
      };
    if ((own === null) !== (theirs === null))
      return {
        rule: `“${figure.label}” and “${against.label}” cannot be compared: one of them is an amount in a currency and the other is a plain number.`,
      };
    for (const one of [own, theirs])
      if (one && 'via' in one && one.via) {
        const of = target(
          rows(revision, 'relations').find((r) => r.relationId === one.via)
            ?.targetEntity,
        );
        const query = recordGetOf(revision, of);
        if (!query)
          return {
            rule: `The currency of “${against.label}” is not one a person can read.`,
          };
        reads.set(of, String(query.queryId));
      }
    checks.push({
      fieldId: check.fieldId,
      label: figure.label,
      through,
      againstFieldId: check.againstFieldId,
      againstLabel: against.label,
      ...(check.percent !== undefined && { percent: check.percent }),
      ...(check.amount !== undefined && { amount: check.amount }),
      ...(check.together && { together: true as const }),
      ...(check.whenNone && { whenNone: 'ask' as const }),
      ...(own && theirs && { currency: { own, theirs } }),
      ...(units && { units }),
    });
  }
  // What was called off, or withdrawn, uses nothing up.
  const item = rows(revision, 'openItems').find(
    (one) => one.entityId === entityId,
  );
  const off = rows(machine, 'transitions').flatMap((move) =>
    move.meaning === 'cancels' ? [target(move.toState)] : [],
  );
  const withdrawn = (item?.states as Json | undefined)?.void;
  const texts = rows(revision, 'fields').filter(
    (f) =>
      active(f) && target(f.entity) === lines && kindOf(f) === 'textFieldType',
  );
  const title = texts.find((f) => f.presence === 'required') ?? texts[0];
  const number = rows(revision, 'fields').find(
    (f) =>
      active(f) &&
      target(f.entity) === lines &&
      String(f.fieldId).endsWith('_line_number'),
  );
  return {
    relationId: declared.relationId,
    entityId: lines,
    ...(number ? { numberFieldId: String(number.fieldId) } : {}),
    ...(title ? { titleFieldId: String(title.fieldId) } : {}),
    stateFieldId: stateFieldIdOf(machine),
    notCounted: [
      ...new Set([
        fromStateId,
        ...off,
        ...(typeof withdrawn === 'string' ? [withdrawn] : []),
      ]),
    ].sort(),
    checks,
    reads: [...reads].map(([of, queryId]) => ({ entityId: of, queryId })),
  };
}

function exact(value: string): { units: bigint; scale: number } | null {
  const match = /^(-?)(\d{1,60})(?:\.(\d{1,60}))?$/u.exec(value);
  if (!match) return null;
  const fraction = match[3] ?? '';
  const units = BigInt(`${match[2]!}${fraction}`);
  return { units: match[1] ? -units : units, scale: fraction.length };
}

/**
 * Whether a figure is above the other by more than a limit allows. Exactly at a
 * limit is inside. Both limits count: over one of them is over.
 */
export function overLimit(
  value: string,
  limit: string,
  { percent, amount }: Pick<LineLimit, 'percent' | 'amount'>,
): boolean | null {
  const [v, l, p, a] = [value, limit, percent ?? '0', amount ?? '0'].map(exact);
  if (!v || !l || !p || !a) return null;
  const scale = Math.max(v.scale, l.scale, a.scale);
  const at = (one: { units: bigint; scale: number }) =>
    one.units * 10n ** BigInt(scale - one.scale);
  const above = at(v) - at(l);
  if (above <= 0n) return false;
  const base = at(l) < 0n ? -at(l) : at(l);
  return (
    (percent !== undefined &&
      above * 100n * 10n ** BigInt(p.scale) > base * p.units) ||
    (amount !== undefined && above > at(a))
  );
}

/** The units of a limit: named by its author, or as the design says them. */
function unitsOf(
  revision: unknown,
  check: LineLimit,
): CompiledLineLimit['units'] {
  const field = (fieldId: string) =>
    rows(revision, 'fields').find((f) => f.fieldId === fieldId);
  const of = (named: string | undefined, figure: string) => {
    if (named) return { fieldId: named };
    const row = field(figure);
    return row ? unitOf(revision, row) : null;
  };
  const own = of(check.unitFieldId, check.fieldId);
  const theirs = of(check.againstUnitFieldId, check.againstFieldId);
  return own || theirs
    ? { ...(own && { own }), ...(theirs && { theirs }) }
    : undefined;
}

/** How a limit treats units, for whoever writes or reviews it. */
export function unitWords(revision: unknown, check: LineLimit): string {
  const units = unitsOf(revision, check);
  const name = (one: LineUnit) =>
    'code' in one
      ? one.code.replace(/^.*[.:]/u, '')
      : `"${String(rows(revision, 'fields').find((f) => f.fieldId === one.fieldId)?.label ?? one.fieldId)}"`;
  if (!units) return 'units are not compared, because neither figure names one';
  if (!units.own || !units.theirs)
    return `only one of the two figures names a unit (${name((units.own ?? units.theirs)!)}), so every such line needs it`;
  return `a line in another unit, or without one, needs it too (${name(units.own)} here, ${name(units.theirs)} there)`;
}

/** "5 %", "0.50", "5 % or 0.50". */
export const limitWords = ({
  percent,
  amount,
}: Pick<LineLimit, 'percent' | 'amount'>): string =>
  [
    ...(percent !== undefined ? [`${percent} %`] : []),
    ...(amount !== undefined ? [amount] : []),
  ].join(' or ');
