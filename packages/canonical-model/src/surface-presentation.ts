import { derivedStateFieldId, selectedFieldIds } from './board.js';
import {
  BUSINESS_DATE_FIELD_ID,
  formulaFieldType,
} from './formula-validation-bindings.js';
import {
  sameValidationValue,
  type ResolvedOperand,
  type Truth,
  type ValidationPredicate,
  type ValidationScalar,
} from './formula-validation.js';
import {
  conditionReads,
  conditionTruth,
  operandKey,
  type Condition,
  type ConditionOperand,
  type ConditionValue,
} from './condition.js';
import type {
  EngineCatalogue,
  EngineColumnDeclaration,
} from './engine-sources.js';
import { bindLineTotals } from './line-totals.js';
import {
  CONTEXT_OPERANDS,
  RENDERED_SIZING,
  RENDERED_TONE_PLACEMENTS,
  MAX_TONE_RULES,
  type ButtonLook,
  type Placement,
  type PresentationOperandType,
  type StatePlacement,
  type SurfacePresentationRevision,
  type Tone,
  type TonePlacement,
} from './surface-presentation-schema.js';
import { lineSource, pageParts, type PageParts } from './surface-page-look.js';

type Row = Record<string, unknown>;
export interface PresentationSource {
  readonly fields?: readonly Row[];
  readonly surfaces: readonly Row[];
  readonly queries: readonly Row[];
  readonly operations?: readonly Row[];
  readonly documentGenerations?: readonly Row[];
  readonly stateMachines?: readonly Row[];
  readonly calculatedDisplayFields?: readonly Row[];
  readonly rollups?: readonly Row[];
  readonly derivedTotals?: readonly Row[];
}
const target = (ref: unknown) =>
  (ref as { targetId?: string } | undefined)?.targetId;
const live = (row: Row | undefined): row is Row =>
  !!row && row.lifecycle !== 'retired';

const fieldKind = (def: PresentationSource, fieldId: string) =>
  (
    def.fields?.find((f) => f.fieldId === fieldId)?.fieldType as
      { kind?: string } | undefined
  )?.kind;

/** A refusal that names the affected ID (rule 10). */
export class PresentationProblem extends Error {
  constructor(
    readonly subject: string,
    message: string,
  ) {
    super(`${message} (${subject})`);
  }
}

interface ListColumnLike {
  readonly field: string;
  readonly label?: string;
  /** TOTALS-SHOWN-1: a total, read once for each row that is shown. */
  readonly total?: unknown;
  /** SMART-LIST-1: a figure an engine gives beside each record. */
  readonly figure?: unknown;
  readonly columnId: string;
}
interface ListLike {
  /** SMART-LIST-1: its rows are those of an engine. */
  readonly source?: { readonly sourceId: string };
  readonly columns: readonly ListColumnLike[];
  readonly views: readonly { readonly viewId: string }[];
}

/**
 * The placements a surface exposes, derived from its compiled slots, list,
 * layouts, line tables, board and launcher -- never hand-listed per module.
 */
export function surfacePlacements(
  def: PresentationSource,
  surface: Row,
): Placement[] {
  const v = 'v6' as const;
  const out: Placement[] = [];
  const slots = (surface.slots as { slot: string; slotId: string }[]) ?? [];
  const list = surface.list as ListLike | undefined;
  if (surface.archetype === 'list' && list) {
    if (slots.some((s) => s.slot === 'dataGrid' || s.slot === 'title'))
      out.push({ schemaVersion: v, kind: 'listToolbar' });
    out.push({ schemaVersion: v, kind: 'listRow' });
    for (const column of list.columns)
      out.push({ schemaVersion: v, kind: 'listCell', fieldId: column.field });
  }
  if (surface.archetype === 'board')
    out.push({ schemaVersion: v, kind: 'boardCard' });
  if (surface.surfaceRole === 'record') {
    if (slots.some((s) => s.slot === 'commandBar'))
      out.push({ schemaVersion: v, kind: 'formHeader' });
    const parts = pageParts(def, surface);
    for (const { id } of parts.sections)
      out.push({ schemaVersion: v, kind: 'formSection', sectionId: id });
    for (const { id } of parts.fields)
      out.push({ schemaVersion: v, kind: 'field', fieldId: id });
    for (const { id } of parts.buttons)
      out.push({ schemaVersion: v, kind: 'button', buttonId: id });
    for (const { id: tableId, columns } of parts.tables) {
      out.push({ schemaVersion: v, kind: 'lineTableToolbar', tableId });
      out.push({ schemaVersion: v, kind: 'lineTable', tableId });
      out.push({ schemaVersion: v, kind: 'lineRow', tableId });
      for (const { id } of columns)
        out.push({ schemaVersion: v, kind: 'lineCell', tableId, fieldId: id });
    }
  }
  const metrics =
    (surface.launcher as { metrics?: { metricId?: string }[] } | undefined)
      ?.metrics ?? [];
  for (const metric of metrics)
    if (metric.metricId)
      out.push({
        schemaVersion: v,
        kind: 'metricCard',
        metricId: metric.metricId,
      });
  if (surface.archetype === 'home')
    for (const slot of slots)
      out.push({ schemaVersion: v, kind: 'homeSection', slotId: slot.slotId });
  return out;
}

/** The operands a surface's rows carry, with their pinned types. */
export interface PresentationOperand {
  readonly fieldId: string;
  readonly label: string;
  readonly type: PresentationOperandType;
  /** SMART-LIST-1: a value of an engine: it is compared with a value a person
   * types, which says of what type it is. */
  readonly engine?: true;
  /** For a choice or lifecycle state: the option IDs it may equal. */
  readonly options?: readonly { readonly id: string; readonly label: string }[];
}

/**
 * Every value a list row already reads: the fields its query selects, the
 * calculated displays shown on it, and the totals that are columns of it. A tone rule reads nothing else (rule 2:
 * no new read, so no new company or field boundary to cross).
 */
export function presentationOperands(
  def: PresentationSource,
  surface: Row,
  /** What the engines of this design declare, for whoever offers a rule. A
   * stored design is read without it (`typedByRule`). */
  engines?: () => EngineCatalogue,
): PresentationOperand[] {
  const over = (surface.list as ListLike | undefined)?.source;
  if (over)
    return (engines?.().sources.get(over.sourceId)?.columns ?? []).flatMap(
      engineOperand,
    );
  const query = def.queries.find(
    (q) => q.queryId === target(surface.dataSource),
  );
  if (!query) return [];
  const list = surface.list as ListLike | undefined;
  const label = (fieldId: string, fallback: unknown) =>
    String(
      (list?.columns as { field: string; label?: string }[] | undefined)?.find(
        (c) => c.field === fieldId,
      )?.label ??
        fallback ??
        fieldId,
    );
  const out: PresentationOperand[] = [];
  for (const fieldId of selectedFieldIds(query)) {
    const field = def.fields?.find((f) => f.fieldId === fieldId);
    if (field) {
      if (!live(field)) continue;
      const fieldType = field.fieldType as Row & { kind: string };
      if (fieldType.kind === 'enumFieldType') {
        out.push({
          fieldId,
          label: label(fieldId, field.label),
          type: { kind: 'text' },
          options: (
            (fieldType.options as { optionId: string; label?: string }[]) ?? []
          ).map((o) => ({
            id: o.optionId,
            label: String(o.label ?? o.optionId),
          })),
        });
        continue;
      }
      if (
        (
          def as { dateTimeFields?: { fieldId: string }[] }
        ).dateTimeFields?.some((d) => d.fieldId === fieldId)
      )
        continue;
      const type = formulaFieldType(
        field as Parameters<typeof formulaFieldType>[0],
        def as unknown as Parameters<typeof formulaFieldType>[1],
      );
      if (!type || type.kind === 'address' || type.kind === 'dateTime')
        continue;
      out.push({
        fieldId,
        label: label(fieldId, field.label),
        type: type as PresentationOperandType,
      });
      continue;
    }
    const machine = (def.stateMachines ?? []).find(
      (m) =>
        live(m) &&
        ((m.stateField as { fieldId?: string } | undefined)?.fieldId ??
          derivedStateFieldId(String(m.machineId))) === fieldId,
    );
    if (machine)
      out.push({
        fieldId,
        label: label(fieldId, 'Status'),
        type: { kind: 'text' },
        options: (
          (machine.states as { stateId: string; label?: string }[]) ?? []
        ).map((s) => ({ id: s.stateId, label: String(s.label ?? s.stateId) })),
      });
  }
  for (const calculated of def.calculatedDisplayFields ?? []) {
    const sinks =
      (calculated.displaySinks as { kind: string; surfaceId: string }[]) ?? [];
    const result = calculated.resultType as {
      precision: number;
      scale: number;
      currency: string | null;
      unit: string | null;
    };
    if (
      !sinks.some(
        (s) => s.kind === 'list' && s.surfaceId === surface.surfaceId,
      ) ||
      result.precision > 38 ||
      result.scale > 18
    )
      continue;
    out.push({
      fieldId: String(calculated.fieldId),
      label: String(calculated.label),
      type: { kind: 'decimal', ...result },
    });
  }
  for (const { field, figure, label: name } of list?.columns ?? []) {
    const of = figure ? engines?.().figures.get(field) : undefined;
    if (of)
      out.push(
        ...engineOperand({
          columnId: of.figureId,
          label: String(name ?? of.label),
          value: of.value,
        }),
      );
  }
  // SMALL-GAPS-275: "hours run ahead of the plan" is a rule on a total.
  const totals = (list?.columns ?? []).filter((column) => column.total);
  if (totals.length) {
    const bound = bindLineTotals(
      def as unknown as Parameters<typeof bindLineTotals>[0],
    );
    for (const { field, label: name } of totals) {
      const type =
        bound.status === 'bound'
          ? bound.binding.totalTypes.get(field)
          : undefined;
      // Money whose currency each record stores has no one currency to compare.
      if (type && type.scale <= 18 && !(type as { binding?: unknown }).binding)
        out.push({
          fieldId: field,
          label: String(name ?? field),
          type: {
            kind: 'decimal',
            precision: Math.min(38, type.precision),
            scale: type.scale,
            currency: type.currency,
            unit: type.unit,
          },
        });
    }
  }
  return out;
}

/**
 * SMART-LIST-1: the values of an engine a stored rule reads, each of the type of
 * the literal it is compared with: what the engine declares today is no part of
 * a stored design. A value that is of another type by then shows no colour.
 */
export function typedByRule(
  surface: Row,
  when: ValidationPredicate,
): PresentationOperand[] {
  const list = surface.list as ListLike | undefined;
  const engine = (fieldId: string) =>
    !!list?.source ||
    !!list?.columns.some((column) => column.figure && column.field === fieldId);
  const found: PresentationOperand[] = [];
  const walk = (term: ValidationPredicate): void => {
    if (term.kind === 'all' || term.kind === 'any') term.terms.forEach(walk);
    else if (term.kind === 'not') walk(term.term);
    else if (term.kind === 'comparison')
      for (const [side, other] of [
        [term.left, term.right],
        [term.right, term.left],
      ] as const) {
        if (
          side.kind !== 'field' ||
          other.kind !== 'literal' ||
          other.scalar.kind === 'dateTime' ||
          !engine(side.fieldId)
        )
          continue;
        const { value, ...type } = other.scalar;
        void value;
        found.push({
          fieldId: side.fieldId,
          label: side.fieldId,
          type: type as PresentationOperandType,
          engine: true,
        });
      }
  };
  walk(when);
  return found;
}

/** SMART-LIST-1: a value of an engine as a colour rule reads it. A moment, a
 * record and an amount whose currency each row stores have no one value to
 * compare with. */
function engineOperand({
  columnId: fieldId,
  label,
  value,
}: Pick<
  EngineColumnDeclaration,
  'columnId' | 'label' | 'value'
>): PresentationOperand[] {
  const number = (scale: number, currency: string | null = null) => [
    {
      fieldId,
      label,
      engine: true as const,
      type: {
        kind: 'decimal' as const,
        precision: 38,
        scale,
        currency,
        unit: null,
      },
    },
  ];
  const text = (options?: PresentationOperand['options']) => [
    {
      fieldId,
      label,
      engine: true as const,
      type: { kind: 'text' as const },
      ...(options && { options }),
    },
  ];
  switch (value.kind) {
    case 'date':
      return [{ fieldId, label, engine: true, type: { kind: 'date' } }];
    case 'count':
      return number(0);
    case 'quantity':
      return typeof value.unit === 'string' ? number(6) : [];
    case 'money':
      return typeof value.currency === 'string'
        ? number(4, value.currency)
        : [];
    case 'choice':
      return text(
        value.options.map(({ optionId, label: name }) => ({
          id: optionId,
          label: name,
        })),
      );
    case 'yesNo':
      return text([
        { id: 'true', label: 'Yes' },
        { id: 'false', label: 'No' },
      ]);
    case 'text':
      return text();
    default:
      return [];
  }
}

function sameType(
  left: PresentationOperandType,
  right: PresentationOperandType | ValidationScalar,
) {
  return (
    left.kind === right.kind &&
    (left.kind !== 'decimal' ||
      (right.kind === 'decimal' &&
        left.currency === right.currency &&
        left.unit === right.unit))
  );
}

/** One place of one surface, for what is judged to be looked up by. */
export const placementKey = (p: Placement): string =>
  [
    p.kind,
    ...('tableId' in p ? [p.tableId] : []),
    ...('fieldId' in p ? [p.fieldId] : []),
    ...('buttonId' in p ? [p.buttonId] : []),
    ...('sectionId' in p ? [p.sectionId] : []),
    ...('metricId' in p ? [p.metricId] : []),
    ...('slotId' in p ? [p.slotId] : []),
  ].join(':');

/**
 * Bind one rule's condition on this surface: every operand a value the row
 * already reads, compared with a value of the same type, currency and unit.
 * Returns the operand types the renderer needs to build exact scalars.
 */
export function bindToneCondition(
  operands: readonly PresentationOperand[],
  ruleId: string,
  when: Condition,
): Record<string, PresentationOperandType> {
  const byId = new Map(operands.map((o) => [o.fieldId, o]));
  const used = new Map<string, PresentationOperandType>();
  const fail = (subject: string, message: string): never => {
    throw new PresentationProblem(subject, message);
  };
  const typeOf = (operand: ConditionOperand): PresentationOperandType => {
    if (operand.kind === 'today')
      return fail(ruleId, 'A look cannot go by today; name a fixed day');
    if (operand.kind === 'engine')
      return fail(operand.valueId, 'Name this value as a field of the page');
    if (operand.kind === 'path' || operand.kind === 'link')
      return fail(
        ruleId,
        'A tone rule cannot read a linked record in this release',
      );
    if (operand.kind === 'literal') {
      // A date-time is never an authored literal (X7).
      if (operand.scalar.kind === 'dateTime')
        return fail(ruleId, 'A tone rule cannot compare date-times');
      return operand.scalar.kind === 'decimal'
        ? {
            kind: 'decimal',
            precision: operand.scalar.precision,
            scale: operand.scalar.scale,
            currency: operand.scalar.currency,
            unit: operand.scalar.unit,
          }
        : { kind: operand.scalar.kind };
    }
    if (
      operand.fieldId === BUSINESS_DATE_FIELD_ID ||
      CONTEXT_OPERANDS.has(operand.fieldId)
    )
      return fail(
        operand.fieldId,
        'A tone rule cannot read a context value (today, this week, me) in this release',
      );
    const found =
      byId.get(operand.fieldId) ??
      fail(
        operand.fieldId,
        'The rule reads a value this page or list does not',
      );
    used.set(operand.fieldId, found.type);
    if (operand.select === 'textLength') {
      if (found.type.kind !== 'text')
        fail(operand.fieldId, 'Only text has a length');
      return { kind: 'integer' };
    }
    return found.type;
  };
  const walk = (term: Condition, depth: number): void => {
    if (depth > 4) fail(ruleId, 'The condition is nested too deeply');
    switch (term.kind) {
      case 'required':
        typeOf(term.operand);
        return;
      case 'not':
        walk(term.term, depth + 1);
        return;
      case 'all':
      case 'any':
        for (const child of term.terms) walk(child, depth + 1);
        return;
      case 'comparison': {
        const left = typeOf(term.left);
        const right = typeOf(term.right);
        if (!sameType(left, right))
          fail(ruleId, 'Compare values with the same type, currency and unit');
        if (
          term.operator !== 'equal' &&
          term.operator !== 'notEqual' &&
          (left.kind === 'text' || left.kind === 'boolean')
        )
          fail(ruleId, 'Use a number or date for an ordered comparison');
        for (const [side, other] of [
          [term.left, term.right],
          [term.right, term.left],
        ] as const) {
          if (side.kind !== 'field' || side.select !== 'value') continue;
          const options = byId.get(side.fieldId)?.options;
          if (
            options &&
            other.kind === 'literal' &&
            other.scalar.kind === 'text' &&
            !options.some((o) => o.id === other.scalar.value)
          )
            fail(side.fieldId, 'Choose one of the listed options');
        }
        return;
      }
    }
  };
  walk(when, 1);
  return Object.fromEntries(
    [...used].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
}

/**
 * The compiled surface key. A retired revision is carried, never validated
 * (rule 10). An active one binds every rule it can on this base.
 *
 * `authoring` (the authoring base only, as Board v2's eligibility gates):
 * every rule and sized column must target what the surface exposes and this
 * release renders, by stable ID, or the change is refused by name.
 * `structural` (normalization, the compiler, admission, another base): a rule
 * or sized column whose placement or value is gone is carried INERT with a
 * diagnostic naming the affected ID. It stops applying and never mis-colours,
 * so hiding a column or removing a field never blocks arranging the list.
 */
export function compilePresentation(
  def: PresentationSource,
  surface: Row,
  mode: 'authoring' | 'structural' = 'structural',
): {
  revision: SurfacePresentationRevision;
  operands?: Record<string, Record<string, PresentationOperandType>>;
  inert?: { id: string; subject: string; reason: string }[];
} {
  const revision = surface.presentation as SurfacePresentationRevision;
  if (revision.surface !== surface.surfaceId)
    throw new PresentationProblem(
      String(surface.surfaceId),
      'The presentation names another surface',
    );
  if (revision.status === 'retired') return { revision };
  const subject = String(surface.surfaceId);
  const list = surface.list as ListLike | undefined;
  const placements = new Set(
    surfacePlacements(def, surface).map((p) => placementKey(p)),
  );
  const states = revision.states ?? [];
  const ruleIds = [...revision.toneRules, ...states].map((r) => r.ruleId);
  if (new Set(ruleIds).size !== ruleIds.length)
    throw new PresentationProblem(subject, 'Each tone rule needs its own ID');
  if (revision.toneRules.length > MAX_TONE_RULES)
    throw new PresentationProblem(subject, 'Too many tone rules');
  const inert: { id: string; subject: string; reason: string }[] = [];
  const check = (id: string, work: () => void) => {
    try {
      work();
    } catch (error) {
      if (mode === 'authoring' || !(error instanceof PresentationProblem))
        throw error;
      inert.push({ id, subject: error.subject, reason: error.message });
    }
  };
  const operands = presentationOperands(def, surface);
  // A line is judged by its own values, the rest of a page by the record's.
  const lineOperands = new Map<string, PresentationOperand[]>();
  const operandsFor = (place: TonePlacement | StatePlacement) => {
    if (place.kind !== 'lineRow' && place.kind !== 'lineCell') return operands;
    const known = lineOperands.get(place.tableId);
    if (known) return known;
    const source = lineSource(surface, place.tableId);
    const read = source ? presentationOperands(def, source) : [];
    lineOperands.set(place.tableId, read);
    return read;
  };
  const bound: Record<string, Record<string, PresentationOperandType>> = {};
  for (const rule of revision.toneRules)
    check(rule.ruleId, () => {
      if (!RENDERED_TONE_PLACEMENTS.has(rule.target.kind))
        throw new PresentationProblem(
          rule.ruleId,
          `This release does not render a tone on a ${rule.target.kind} placement`,
        );
      if (!placements.has(placementKey(rule.target)))
        throw new PresentationProblem(
          rule.target.kind === 'listCell' ? rule.target.fieldId : rule.ruleId,
          'The tone targets a placement this surface does not have',
        );
      bound[rule.ruleId] = bindToneCondition(
        [...operandsFor(rule.target), ...typedByRule(surface, rule.when)],
        rule.ruleId,
        rule.when,
      );
    });
  for (const rule of states)
    check(rule.ruleId, () => {
      if (!placements.has(placementKey(rule.target)))
        throw new PresentationProblem(
          rule.ruleId,
          'The rule names a part this page does not have',
        );
      if (
        rule.effect === 'disable' &&
        rule.target.kind !== 'button' &&
        rule.target.kind !== 'field'
      )
        throw new PresentationProblem(
          rule.ruleId,
          'Only a button or a field is greyed out; hide this instead',
        );
      bound[rule.ruleId] = bindToneCondition(operands, rule.ruleId, rule.when);
    });
  const parts = pageParts(def, surface);
  checkButtons(
    revision,
    placements,
    new Set(parts.buttons.flatMap((one) => (one.opens ? [one.id] : []))),
    subject,
    check,
  );
  checkNextSteps(revision, parts, subject, check);
  const sized = new Set<string>();
  for (const entry of revision.sizing) {
    const key = sizingKey(entry);
    if (sized.has(key))
      throw new PresentationProblem(key, 'Size each column once');
    sized.add(key);
    check(key, () => {
      if (!RENDERED_SIZING.has(entry.kind))
        throw new PresentationProblem(
          subject,
          `This release does not size a ${entry.kind}`,
        );
      if (
        entry.kind === 'listColumn' &&
        !list?.columns.some((c) => c.field === entry.fieldId)
      )
        throw new PresentationProblem(
          entry.fieldId,
          'The sized column is not on this list',
        );
      if (
        entry.kind === 'listColumn' &&
        entry.bar !== undefined &&
        !['integerFieldType', 'exactDecimalFieldType'].includes(
          String(fieldKind(def, entry.fieldId)),
        )
      )
        throw new PresentationProblem(
          entry.fieldId,
          'Only a whole or decimal number shows as a percent bar',
        );
      if (
        entry.kind === 'formField' &&
        !parts.fields.some((field) => field.id === entry.fieldId)
      )
        throw new PresentationProblem(
          entry.fieldId,
          'The sized field is not on this page',
        );
      if (entry.kind !== 'lineColumn' && entry.kind !== 'lineTable') return;
      const table = parts.tables.find((one) => one.id === entry.tableId);
      if (!table)
        throw new PresentationProblem(
          entry.tableId,
          'The line table is not on this page',
        );
      const named =
        entry.kind === 'lineColumn'
          ? [entry.fieldId]
          : [...entry.order, ...entry.hidden];
      const missing = named.find(
        (id) => !table.columns.some((column) => column.id === id),
      );
      if (missing !== undefined && (mode === 'authoring' || named.length === 1))
        throw new PresentationProblem(
          missing,
          'The column is not in this line table',
        );
      if (entry.kind !== 'lineTable') return;
      if (
        new Set(entry.order).size !== entry.order.length ||
        new Set(entry.hidden).size !== entry.hidden.length
      )
        throw new PresentationProblem(entry.tableId, 'Name each column once');
      const hidden = table.columns.filter((column) =>
        entry.hidden.includes(column.id),
      );
      if (hidden.some((column) => column.names))
        throw new PresentationProblem(
          hidden.find((column) => column.names)!.id,
          'The column that names a line always shows',
        );
      if (hidden.length === table.columns.length)
        throw new PresentationProblem(
          entry.tableId,
          'Leave at least one column to see',
        );
    });
  }
  if ((revision.density !== null || revision.viewDensity.length) && !list)
    throw new PresentationProblem(subject, 'Density applies to a list');
  if (revision.labels && list)
    throw new PresentationProblem(
      subject,
      'Where names stand applies to a record page',
    );
  for (const view of revision.viewDensity)
    check(view.viewId, () => {
      if (!list?.views.some((v) => v.viewId === view.viewId))
        throw new PresentationProblem(
          view.viewId,
          'The view is not on this list',
        );
    });
  return {
    revision,
    ...(Object.keys(bound).length ? { operands: bound } : {}),
    ...(inert.length ? { inert } : {}),
  };
}

/** What a size is of, by the one key it is dropped or replaced by. */
export function sizingKey(
  entry: SurfacePresentationRevision['sizing'][number],
): string {
  switch (entry.kind) {
    case 'listColumn':
    case 'formField':
      return entry.fieldId;
    case 'lineColumn':
      return `${entry.tableId}/${entry.fieldId}`;
    case 'lineTable':
      return entry.tableId;
    case 'card':
      return entry.kind;
  }
}

function checkButtons(
  {
    buttons = [],
    menus = [],
  }: Pick<SurfacePresentationRevision, 'buttons' | 'menus'>,
  placements: ReadonlySet<string>,
  /** The buttons that open a task, wherever they are pressed. */
  opening: ReadonlySet<string>,
  subject: string,
  check: (id: string, work: () => void) => void,
) {
  if (new Set(buttons.map((one) => one.buttonId)).size !== buttons.length)
    throw new PresentationProblem(subject, 'State each button once');
  if (buttons.filter((one) => one.purpose === 'main').length > 1)
    throw new PresentationProblem(
      subject,
      'One button of a page is the main one; make the others ordinary',
    );
  if (new Set(menus.map((one) => one.menuId)).size !== menus.length)
    throw new PresentationProblem(subject, 'State each drop-down once');
  const has = (place: Placement) => placements.has(placementKey(place));
  const v = 'v6' as const;
  const stands = (place: ButtonLook['place']) =>
    place?.at === 'section'
      ? has({
          schemaVersion: v,
          kind: 'formSection',
          sectionId: place.sectionId,
        })
      : place?.at !== 'field' ||
        has({ schemaVersion: v, kind: 'field', fieldId: place.fieldId });
  for (const menu of menus)
    check(menu.menuId, () => {
      if (!stands(menu.place))
        throw new PresentationProblem(
          menu.menuId,
          'The drop-down stands beside a part this page does not have',
        );
    });
  const opened = new Set<string>();
  for (const look of buttons)
    check(look.buttonId, () => {
      if (!has({ schemaVersion: v, kind: 'button', buttonId: look.buttonId }))
        throw new PresentationProblem(
          look.buttonId,
          'The button is not on this page',
        );
      const place = look.place;
      if (!stands(place))
        throw new PresentationProblem(
          look.buttonId,
          'The button stands beside a part this page does not have',
        );
      if (
        place?.at === 'menu' &&
        place.menuId !== undefined &&
        !menus.some((menu) => menu.menuId === place.menuId)
      )
        throw new PresentationProblem(
          look.buttonId,
          'The button is in a drop-down this page does not have',
        );
      const opens = place?.at === 'field' && place.opens === true;
      if ((opens || look.onForm) && !opening.has(look.buttonId))
        throw new PresentationProblem(
          look.buttonId,
          'Only a button that opens a pop-up can be behind a field or on the form',
        );
      if (opens) {
        if (opened.has(place.fieldId))
          throw new PresentationProblem(
            look.buttonId,
            'One field opens one pop-up; put the other button beside it',
          );
        opened.add(place.fieldId);
      }
      // Rows of a list open a task of the record or its form; a move of its
      // stage is made on the record itself, or on a Board.
      if (
        place?.at === 'rows' &&
        look.buttonId !== 'edit' &&
        !opening.has(look.buttonId)
      )
        throw new PresentationProblem(
          look.buttonId,
          'This button stays on the record page; a Board moves stages in a list',
        );
    });
}

/** What one button of a stage is dropped by, when it is not there any more. */
export const nextStepKey = (stateId: string, buttonId: string): string =>
  `${stateId}/${buttonId}`;

/** NEXT-STEP-1: the stages and buttons of this very page, each said once. */
function checkNextSteps(
  {
    nextSteps = [],
    buttons = [],
  }: Pick<SurfacePresentationRevision, 'nextSteps' | 'buttons'>,
  parts: PageParts,
  subject: string,
  check: (id: string, work: () => void) => void,
) {
  const making = new Set(
    parts.buttons.flatMap((one) => (one.makes ? [one.id] : [])),
  );
  for (const { buttonId, goesTo } of buttons)
    if (goesTo)
      check(buttonId, () => {
        if (!making.has(buttonId))
          throw new PresentationProblem(
            buttonId,
            'This button makes no record a person could stand on afterwards',
          );
      });
  if (new Set(nextSteps.map((one) => one.stateId)).size !== nextSteps.length)
    throw new PresentationProblem(
      subject,
      'Say once what comes next at a stage',
    );
  const stages = new Set(parts.stages.map((one) => one.id));
  const there = new Set(
    [...parts.buttons, ...parts.listButtons].map((one) => one.id),
  );
  for (const { stateId, buttons: next } of nextSteps) {
    if (new Set(next).size !== next.length)
      throw new PresentationProblem(
        stateId,
        'Name a button once for each stage',
      );
    check(stateId, () => {
      if (!stages.has(stateId))
        throw new PresentationProblem(
          stateId,
          'This page shows no such stage of its record',
        );
    });
    for (const buttonId of next)
      check(nextStepKey(stateId, buttonId), () => {
        if (!there.has(buttonId))
          throw new PresentationProblem(
            buttonId,
            'The next step is not a button of this record',
          );
      });
  }
}

/** A rule ready to evaluate: a tenant's declared rule, or one a release derives. */
export interface EvaluableTone {
  readonly ruleId: string;
  readonly target: TonePlacement;
  readonly when: ValidationPredicate;
  readonly tone: Tone;
  readonly reason: string;
  readonly operands: Readonly<Record<string, PresentationOperandType>>;
  /**
   * How the tone shows. A declared rule always shows its word. A rule a
   * release derives from its own declaration may show a glyph with the word
   * as its accessible name, and name its own marker attribute.
   */
  readonly mark?: { readonly glyph: string; readonly attribute: string };
}

export function evaluableTones(compiled: {
  readonly revision: SurfacePresentationRevision;
  readonly operands?:
    Record<string, Record<string, PresentationOperandType>> | undefined;
  readonly inert?:
    readonly { readonly id: string; readonly subject: string }[] | undefined;
}): EvaluableTone[] {
  if (compiled.revision.status !== 'active') return [];
  const inert = new Set((compiled.inert ?? []).map((entry) => entry.id));
  return compiled.revision.toneRules
    .flatMap((rule) => (inert.has(rule.ruleId) ? [] : [rule]))
    .map((rule) => ({
      ruleId: rule.ruleId,
      target: rule.target,
      when: rule.when,
      tone: rule.tone,
      reason: rule.reason.text,
      operands: compiled.operands?.[rule.ruleId] ?? {},
    }));
}

function readValue(
  values: Readonly<Record<string, unknown>>,
  fieldId: string,
  type: PresentationOperandType | undefined,
): ResolvedOperand {
  const unreadable = {
    status: 'refused',
    code: 'VALIDATION_OPERAND_UNREADABLE',
  } as const;
  const malformed = {
    status: 'refused',
    code: 'VALIDATION_OPERAND_MALFORMED',
  } as const;
  // A withheld value is unreadable: no tone, never a guess (rule 2).
  if (!type || !Object.hasOwn(values, fieldId)) return unreadable;
  const value = values[fieldId];
  if (value === null || value === undefined) return { status: 'absent' };
  if (type.kind === 'boolean')
    return typeof value === 'boolean'
      ? { status: 'present', scalar: { kind: 'boolean', value } }
      : malformed;
  if (typeof value !== 'string') return malformed;
  const scalar: ValidationScalar =
    type.kind === 'decimal' ? { ...type, value } : { kind: type.kind, value };
  return sameValidationValue(scalar, scalar)
    ? { status: 'present', scalar }
    : malformed;
}

export interface AppliedTone {
  readonly ruleId: string;
  readonly tone: Tone;
  readonly reason: string;
  readonly mark?: EvaluableTone['mark'];
}

export interface RowPresentation {
  /** The first holding rule per cell, by field ID, in declared order. */
  readonly cells: ReadonlyMap<string, AppliedTone>;
  readonly row: AppliedTone | null;
  /** Rules that could not be judged on this row (a withheld or malformed value). */
  readonly unavailable: readonly string[];
}

/** What a condition says of these values; `unreadable` when it reads one that
 * is withheld or malformed, so that nothing on the page tells what it is. */
function judged(
  when: Condition,
  operands: Readonly<Record<string, PresentationOperandType>>,
  values: Readonly<Record<string, unknown>>,
): Truth | 'unreadable' {
  const read = new Map<string, ValidationScalar | null>();
  for (const operand of conditionReads(when)) {
    if (operand.kind !== 'field') return 'unreadable';
    const { fieldId } = operand;
    const found = readValue(values, fieldId, operands[fieldId]);
    if (found.status === 'refused') return 'unreadable';
    read.set(
      operandKey(operand),
      found.status === 'present' ? found.scalar : null,
    );
  }
  return conditionTruth(
    when,
    (operand) => read.get(operandKey(operand)) ?? null,
    null,
  );
}

/** What the rules of a page or list can be asked of, in the one language. */
export const lookValues = (
  operands: readonly PresentationOperand[],
): ConditionValue[] =>
  operands.map(({ fieldId, label, type, options }) => ({
    operand: { schemaVersion: 'v6', kind: 'field', fieldId, select: 'value' },
    label,
    ...(options
      ? {
          kind: 'choice',
          options: options.map((one) => ({
            optionId: one.id,
            label: one.label,
          })),
        }
      : type.kind === 'decimal'
        ? type.currency
          ? { kind: 'money', currency: { kind: 'fixed', code: type.currency } }
          : { kind: 'number' }
        : {
            kind: (
              {
                boolean: 'yesNo',
                date: 'day',
                integer: 'number',
                text: 'text',
              } as const
            )[type.kind],
          }),
  }));

/** What a page shows of one record or line, by `placementKey`. */
export interface PageJudgement {
  readonly tones: ReadonlyMap<string, AppliedTone>;
  readonly hidden: ReadonlySet<string>;
  /** The reason beside what is greyed out. */
  readonly disabled: ReadonlyMap<string, string>;
}
type CompiledLook = Parameters<typeof evaluableTones>[0];

/**
 * Judge a page's rules against the values its viewer read, as `presentRow`
 * does: only a condition that is true changes anything. One that cannot be
 * judged, a withheld value above all, leaves the part as it stands. A line
 * table's own colour rules are judged on each line (`tableId`).
 */
export function judgePage(
  compiled: CompiledLook | undefined,
  values: Readonly<Record<string, unknown>>,
  tableId?: string,
): PageJudgement {
  const tones = new Map<string, AppliedTone>();
  const hidden = new Set<string>();
  const disabled = new Map<string, string>();
  if (compiled?.revision.status !== 'active')
    return { tones, hidden, disabled };
  const inert = new Set((compiled.inert ?? []).map((entry) => entry.id));
  const applies = (rule: { ruleId: string; when: ValidationPredicate }) => {
    if (inert.has(rule.ruleId)) return false;
    return (
      judged(rule.when, compiled.operands?.[rule.ruleId] ?? {}, values) ===
      'true'
    );
  };
  for (const rule of compiled.revision.toneRules) {
    const key = placementKey(rule.target);
    const ofLines = 'tableId' in rule.target ? rule.target.tableId : undefined;
    if (ofLines === tableId && !tones.has(key) && applies(rule))
      tones.set(key, {
        ruleId: rule.ruleId,
        tone: rule.tone,
        reason: rule.reason.text,
      });
  }
  if (tableId === undefined)
    for (const rule of compiled.revision.states ?? []) {
      if (!applies(rule)) continue;
      const key = placementKey(rule.target);
      if (rule.effect === 'hide') hidden.add(key);
      else if (!disabled.has(key)) disabled.set(key, rule.reason.text);
    }
  return { tones, hidden, disabled };
}

/**
 * Judge every rule against one row the viewer already read, three-valued:
 * only a `true` condition shows its tone; `unknown` shows none; a withheld or
 * malformed operand shows none and is reported as unavailable.
 */
export function presentRow(
  rules: readonly EvaluableTone[],
  values: Readonly<Record<string, unknown>>,
): RowPresentation {
  const cells = new Map<string, AppliedTone>();
  let row: AppliedTone | null = null;
  const unavailable: string[] = [];
  for (const rule of rules) {
    const result = judged(rule.when, rule.operands, values);
    if (result === 'unreadable') {
      unavailable.push(rule.ruleId);
      continue;
    }
    if (result !== 'true') continue;
    const applied: AppliedTone = {
      ruleId: rule.ruleId,
      tone: rule.tone,
      reason: rule.reason,
      ...(rule.mark ? { mark: rule.mark } : {}),
    };
    if (rule.target.kind === 'listRow') row ??= applied;
    else if (rule.target.kind === 'listCell' && !cells.has(rule.target.fieldId))
      cells.set(rule.target.fieldId, applied);
  }
  return { cells, row, unavailable };
}
