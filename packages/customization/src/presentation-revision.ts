import type { EngineCatalogue } from '../../canonical-model/src/engine-sources.js';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

import {
  BUTTON_ICONS,
  BUTTON_PURPOSES,
  COLUMN_OVERFLOWS,
  COLUMN_WIDTHS,
  DENSITIES,
  FIELD_SPANS,
  LABEL_PLACES,
  MAX_BUTTON_LOOKS,
  MAX_BUTTON_MENUS,
  MAX_NEXT_BUTTONS,
  MAX_NEXT_STAGES,
  MAX_SIZING_ENTRIES,
  MAX_STATE_RULES,
  MAX_TONE_RULES,
  TONES,
  type ButtonLook,
  type ButtonMenu,
  type NextStepChoice,
  type StateRule,
  type ToneRule,
  type SurfacePresentationRevision,
} from '../../canonical-model/src/surface-presentation-schema.js';
import {
  bindToneCondition,
  compilePresentation,
  lookValues,
  nextStepKey,
  placementKey,
  presentationOperands,
  typedByRule,
  PresentationProblem,
  sizingKey,
  surfacePlacements,
  type PresentationOperand,
  type PresentationSource,
} from '../../canonical-model/src/surface-presentation.js';
import {
  lineSource,
  pageParts,
  type PageParts,
} from '../../canonical-model/src/surface-page-look.js';
import {
  asksToday,
  conditionProblem,
  conditionReads,
  type Condition,
} from '../../canonical-model/src/condition.js';
import type {
  ValidationOperand,
  ValidationPredicate,
  ValidationScalar,
} from '../../canonical-model/src/formula-validation.js';
import { withoutEdges } from '../../canonical-model/src/linear-text.js';
import {
  ConditionSchema,
  SurfacePresentationRevisionSchema,
} from '../../canonical-model/src/schemas.js';

/** UI-CUSTOM-1: the persisted member, the revision plus its kind. */
export const PresentationRevisionPatchSchema =
  SurfacePresentationRevisionSchema.extend({
    kind: z.literal('addPresentationRevision'),
  });
export type PresentationRevisionPatch = z.infer<
  typeof PresentationRevisionPatchSchema
>;

type Row = Record<string, unknown>;
const v = 'v6' as const;

/** What a company may present on one list or record page: every value it reads. */
export interface PresentationTarget {
  readonly surfaceId: string;
  readonly label: string;
  /** The current revision, the predecessor of the next one. */
  readonly revisionId: string | null;
  readonly current: SurfacePresentationRevision | null;
  /**
   * IDs of current rules, sized columns and view densities that no longer
   * bind on this base (a hidden column, a removed field or view). The next
   * revision drops them and the approval diff names each one.
   */
  readonly inert: readonly string[];
  readonly operands: readonly PresentationOperand[];
  readonly columns: readonly {
    readonly fieldId: string;
    readonly label: string;
  }[];
  readonly views: readonly {
    readonly viewId: string;
    readonly label: string;
  }[];
  /** SCREENS-UPGRADE-1: a record page's own parts; none on a list. */
  readonly page?: PageParts;
  /** The values the lines of each of its tables read, by table ID. */
  readonly lines?: Readonly<Record<string, readonly PresentationOperand[]>>;
}

export function presentationTargets(
  def: PresentationSource,
  engines?: () => EngineCatalogue,
): PresentationTarget[] {
  return def.surfaces.flatMap((surface: Row) => {
    const list = surface.list as
      | {
          columns: { field: string; label: string }[];
          views: { viewId: string; label: string }[];
        }
      | undefined;
    const page =
      surface.surfaceRole === 'record' && surface.archetype === 'record'
        ? pageParts(def, surface)
        : undefined;
    if (
      surface.lifecycle === 'retired' ||
      (page ? !page.fields.length : surface.archetype !== 'list' || !list)
    )
      return [];
    const current =
      (surface.presentation as SurfacePresentationRevision | undefined) ?? null;
    let inert: string[] = [];
    if (current?.status === 'active')
      try {
        inert = (compilePresentation(def, surface).inert ?? []).map(
          (entry) => entry.id,
        );
      } catch (error) {
        if (!(error instanceof PresentationProblem)) throw error;
      }
    return [
      {
        surfaceId: String(surface.surfaceId),
        label: String(surface.label),
        revisionId: current?.revisionId ?? null,
        current,
        inert,
        operands: presentationOperands(def, surface, engines),
        columns: (list?.columns ?? []).map((c) => ({
          fieldId: c.field,
          label: c.label,
        })),
        views: (list?.views ?? []).map((view) => ({
          viewId: view.viewId,
          label: view.label,
        })),
        ...(page && {
          page,
          lines: Object.fromEntries(
            page.tables.map((table) => [
              table.id,
              presentationOperands(def, lineSource(surface, table.id)!),
            ]),
          ),
        }),
      },
    ];
  });
}

const id = z.string().min(1).max(180).meta({ description: 'ID' });
const COMPARISONS = [
  'equal',
  'notEqual',
  'lessThan',
  'lessThanOrEqual',
  'greaterThan',
  'greaterThanOrEqual',
] as const;
/** A colour's condition as it was asked for before there was one language: one
 * comparison. It is still read; what is offered now is `when`. */
const comparison = {
  fieldId: id.optional(),
  operator: z.enum(COMPARISONS).optional(),
  compareTo: z
    .union([
      z.strictObject({ fieldId: id }),
      z.strictObject({ value: z.string().min(1).max(240) }),
    ])
    .optional(),
};
const partId = z.string().min(1).max(512).meta({ description: 'ID' });

/**
 * What the drafter emits: choices by listed IDs. It is turned into the member
 * by `presentationMember`, which binds types, literals and revision IDs, so
 * the model never writes a digest, a revision ID or a typed scalar.
 */
export const PresentationDraftSchema = z.strictObject({
  kind: z.literal('addPresentationRevision'),
  surface: id,
  tones: z
    .array(
      z.strictObject({
        /** cell and row are of a list; the others are of a record page. */
        target: z.enum([
          'cell',
          'row',
          'field',
          'section',
          'button',
          'line',
          'lineCell',
        ]),
        cellFieldId: id.optional(),
        /** The field, section, button or line table that is coloured. */
        part: partId.optional(),
        when: ConditionSchema.optional(),
        ...comparison,
        tone: z.enum(TONES),
        reason: z.string().trim().min(1).max(80),
      }),
    )
    .max(MAX_TONE_RULES)
    .optional(),
  columns: z
    .array(
      z.strictObject({
        fieldId: id,
        width: z.enum(COLUMN_WIDTHS),
        overflow: z.enum(COLUMN_OVERFLOWS).optional(),
        /** The column is a percentage and shows as a bar. */
        bar: z.literal('percent').optional(),
      }),
    )
    .max(MAX_SIZING_ENTRIES)
    .optional(),
  density: z.enum(DENSITIES).optional(),
  /** A record page's field names; standard follows the application. */
  labels: z.enum([...LABEL_PLACES, 'standard']).optional(),
  /** A record page's own: how wide each field is; standard takes its size away. */
  fields: z
    .array(
      z.strictObject({
        fieldId: id,
        width: z.enum([...FIELD_SPANS, 'standard']),
      }),
    )
    .max(MAX_SIZING_ENTRIES)
    .optional(),
  lineTables: z
    .array(
      z.strictObject({
        table: partId,
        /** The columns that come first, in this order. */
        order: z.array(id).max(40).optional(),
        hidden: z.array(id).max(40).optional(),
        widths: z
          .array(
            z.strictObject({
              fieldId: id,
              width: z.enum(COLUMN_WIDTHS),
              overflow: z.enum(COLUMN_OVERFLOWS).optional(),
            }),
          )
          .max(40)
          .optional(),
      }),
    )
    .max(12)
    .optional(),
  /** One button's whole look; one with nothing but its ID is standard again. */
  buttons: z
    .array(
      z.strictObject({
        button: id,
        purpose: z.enum(BUTTON_PURPOSES).optional(),
        icon: z.enum(BUTTON_ICONS).optional(),
        at: z.enum(['bar', 'menu', 'rows', 'section', 'field']).optional(),
        /** The section or field it stands beside. */
        beside: partId.optional(),
        /** With at menu: the name of a drop-down; without it, the "…" menu. */
        menu: z.string().trim().min(1).max(40).optional(),
        /** With at rows: always in sight, or in the row's "…" menu. */
        row: z.enum(['button', 'menu']).optional(),
        /** With at field: pressing the field's value opens the pop-up. */
        opens: z.boolean().optional(),
        /** Also in the "…" menu of the record's edit form. */
        onForm: z.boolean().optional(),
        /** Where it made one record, the person stands on that one. */
        goesTo: z.literal('made').optional(),
      }),
    )
    .max(MAX_BUTTON_LOOKS)
    .optional(),
  /** Named drop-downs. One that no button is in any more goes by itself. */
  menus: z
    .array(
      z.strictObject({
        name: z.string().trim().min(1).max(40),
        purpose: z.enum(BUTTON_PURPOSES).optional(),
        icon: z.enum(BUTTON_ICONS).optional(),
        at: z.enum(['bar', 'section', 'field']).optional(),
        beside: partId.optional(),
      }),
    )
    .max(MAX_BUTTON_MENUS)
    .optional(),
  /** What comes next at a stage: its buttons, the first that can be pressed
   * counts; none at all says that nothing comes next. Without buttons the page
   * works it out by itself again. */
  nextSteps: z
    .array(
      z.strictObject({
        stage: id,
        buttons: z.array(id).max(MAX_NEXT_BUTTONS).optional(),
      }),
    )
    .max(MAX_NEXT_STAGES)
    .optional(),
  /** What is hidden or greyed out while a condition holds. */
  rules: z
    .array(
      z.strictObject({
        effect: z.enum(['hide', 'disable']),
        target: z.enum(['field', 'section', 'button', 'lineTable']),
        part: partId,
        when: ConditionSchema,
        reason: z.string().trim().min(1).max(80),
      }),
    )
    .max(MAX_STATE_RULES)
    .optional(),
  /**
   * The current rules and sizing are kept by default; a drafted rule with the
   * same reason replaces its namesake. `remove` names reasons to drop, and
   * `replaceCurrent` starts from nothing.
   */
  remove: z.array(z.string().trim().min(1).max(80)).max(24).optional(),
  replaceCurrent: z.boolean().optional(),
  /** The sizes drafted here are all of them; the rules stay. */
  replaceSizing: z.boolean().optional(),
  retire: z.boolean().optional(),
});
export type PresentationDraft = z.infer<typeof PresentationDraftSchema>;

const slug = (text: string) =>
  withoutEdges(text.toLowerCase().replaceAll(/[^a-z0-9]+/gu, '_'), '_').slice(
    0,
    60,
  ) || 'rule';

function literal(operand: PresentationOperand, raw: string): ValidationScalar {
  const type = operand.type;
  if (operand.options) {
    const option = operand.options.find(
      (o) => o.id === raw || o.label.toLowerCase() === raw.trim().toLowerCase(),
    );
    if (!option)
      throw new Error(
        `Choose one of ${operand.options.map((o) => o.label).join(', ')} for ${operand.label}.`,
      );
    return { kind: 'text', value: option.id };
  }
  switch (type.kind) {
    case 'decimal': {
      const value = raw.trim();
      if (!/^-?(?:0|[1-9]\d*)(?:\.\d+)?$/u.test(value))
        throw new Error(`Give ${operand.label} a plain number.`);
      return { ...type, value };
    }
    case 'integer':
      if (!/^-?(?:0|[1-9]\d*)$/u.test(raw.trim()))
        throw new Error(`Give ${operand.label} a whole number.`);
      return { kind: 'integer', value: raw.trim() };
    case 'boolean': {
      const word = raw.trim().toLowerCase();
      if (word === 'true' || word === 'yes')
        return { kind: 'boolean', value: true };
      if (word === 'false' || word === 'no')
        return { kind: 'boolean', value: false };
      throw new Error(
        `Give ${operand.label} yes or no (true, yes, false or no), not "${raw.trim()}".`,
      );
    }
    case 'date':
      return { kind: 'date', value: raw.trim() };
    default:
      return { kind: 'text', value: raw };
  }
}

const comparedColumns = (
  left: PresentationOperand,
  right: PresentationOperand,
) =>
  new Error(
    `Compare ${(left.engine ? left : right).label} with a value you type, not with another column.`,
  );

/**
 * A condition in the one language, as a page's rule holds it: judged by the
 * language's own check, and every literal in the type of what it stands beside.
 */
function lookCondition(
  when: Condition,
  among: readonly PresentationOperand[],
  { label: rowLabel }: Pick<PresentationTarget, 'label'>,
): ValidationPredicate {
  const known = new Map(among.map((one) => [one.fieldId, one]));
  if (asksToday(when))
    throw new Error(
      'What a page looks like cannot go by today. Compare with a fixed day.',
    );
  /** `each` gives the literal beside a value, on whichever side it stands. */
  const walk = (
    one: Condition,
    each: (
      scalar: ValidationScalar,
      beside: PresentationOperand | undefined,
    ) => ValidationScalar,
  ): Condition => {
    switch (one.kind) {
      case 'required':
      case 'linkedHas':
        return one;
      // What a page looks like is kept in the narrower language of its reader.
      case 'hasWords':
      case 'dayOfMonth':
        throw new Error(
          'What a page looks like cannot go by the words in a text or by the day of a month. Compare with a whole value or a fixed day.',
        );
      case 'not':
      case 'someLine':
        return { ...one, term: walk(one.term, each) };
      case 'all':
      case 'any':
        return { ...one, terms: one.terms.map((term) => walk(term, each)) };
      default: {
        const { left, right } = one;
        const beside =
          left.kind === 'field' && left.select === 'value'
            ? known.get(left.fieldId)
            : undefined;
        const other =
          right.kind === 'field' ? known.get(right.fieldId) : undefined;
        if (beside && other && (beside.engine || other.engine))
          throw comparedColumns(beside, other);
        return right.kind === 'literal'
          ? { ...one, right: { ...right, scalar: each(right.scalar, beside) } }
          : one;
      }
    }
  };
  // A choice may be named by its label, a whole number written as one.
  const said = walk(when, (scalar, beside) =>
    beside?.options && scalar.kind === 'text'
      ? literal(beside, scalar.value)
      : scalar.kind === 'integer'
        ? {
            kind: 'decimal',
            value: scalar.value,
            precision: 38,
            scale: 18,
            currency: null,
            unit: null,
          }
        : scalar,
  );
  const problem = conditionProblem(said, lookValues(among), {
    rowLabel,
    ofCompany: false,
  });
  if (problem) throw new Error(problem);
  return walk(said, (scalar, beside) =>
    beside ? literal(beside, String(scalar.value)) : scalar,
  ) as ValidationPredicate;
}

/** One of a page's fields, sections or buttons as a place of the member. */
const placeOf = (kind: 'field' | 'section' | 'button', part: string) =>
  kind === 'field'
    ? ({ schemaVersion: v, kind: 'field', fieldId: part } as const)
    : kind === 'section'
      ? ({ schemaVersion: v, kind: 'formSection', sectionId: part } as const)
      : ({ schemaVersion: v, kind: 'button', buttonId: part } as const);

/** What stands, each in its place, with a redrafted one replaced; then the new. */
const byRule = <T>(
  now: readonly T[],
  next: readonly T[],
  key: (one: T) => string,
): T[] => [
  ...now.map((one) => next.find((two) => key(two) === key(one)) ?? one),
  ...next.filter((two) => !now.some((one) => key(one) === key(two))),
];

/** Turn drafted choices into the member on this base, checked as it compiles. */
export function presentationMember(
  targets: readonly PresentationTarget[],
  input: unknown,
): PresentationRevisionPatch {
  const draft = PresentationDraftSchema.parse(input);
  const target = targets.find((t) => t.surfaceId === draft.surface);
  if (!target) throw new Error('Choose a listed list or record page.');
  if (
    target.page
      ? draft.columns?.length || draft.density
      : draft.labels ||
        draft.fields?.length ||
        draft.lineTables?.length ||
        draft.buttons?.length ||
        draft.menus?.length ||
        draft.nextSteps?.length ||
        draft.rules?.length
  )
    throw new Error(
      target.page
        ? 'A record page has fields, line tables and buttons to size, not list columns.'
        : 'A list has columns and rows to present; field names, fields, line tables, buttons, next steps and rules are of a record page.',
    );
  const namespace = target.surfaceId.split(':')[0]!;
  const active =
    draft.replaceCurrent || target.current?.status !== 'active'
      ? null
      : target.current;
  // An entry that no longer binds on this base (its column hidden, its field
  // or view removed) is dropped, never carried into the strict gates; the
  // approval diff names each dropped entry.
  const binds = (id: string) => !target.inert.includes(id);
  const current = active && {
    ...active,
    toneRules: active.toneRules.filter((rule) => binds(rule.ruleId)),
    sizing: active.sizing.filter((entry) => binds(sizingKey(entry))),
    buttons: (active.buttons ?? []).filter((one) => binds(one.buttonId)),
    menus: (active.menus ?? []).filter((one) => binds(one.menuId)),
    states: (active.states ?? []).filter((rule) => binds(rule.ruleId)),
    nextSteps: (active.nextSteps ?? [])
      .filter((one) => binds(one.stateId))
      .flatMap((one) => {
        const buttons = one.buttons.filter((button) =>
          binds(nextStepKey(one.stateId, button)),
        );
        // One whose every button went is worked out again; it never becomes
        // the company's word that nothing comes next.
        return buttons.length || !one.buttons.length
          ? [{ ...one, buttons }]
          : [];
      }),
    viewDensity: active.viewDensity.filter((view) => binds(view.viewId)),
  };
  const operand = (fieldId: string, among = target.operands) => {
    const found = among.find((o) => o.fieldId === fieldId);
    if (!found)
      throw new Error(
        `The ${target.page ? 'page' : 'list'} does not read ${fieldId}; choose a listed value.`,
      );
    return found;
  };
  const field = (fieldId: string): ValidationOperand => ({
    schemaVersion: v,
    kind: 'field',
    fieldId,
    select: 'value',
  });
  const conditionOf = (
    asked: Pick<
      NonNullable<PresentationDraft['tones']>[number],
      'when' | 'fieldId' | 'operator' | 'compareTo'
    >,
    among: readonly PresentationOperand[],
  ): ValidationPredicate => {
    if (asked.when) return lookCondition(asked.when, among, target);
    if (!asked.fieldId || !asked.operator || !asked.compareTo)
      throw new Error('Say when it holds.');
    const left = operand(asked.fieldId, among);
    // What an engine works out has its type from its engine, which a stored
    // design does not ask: the value beside it says it.
    if ('fieldId' in asked.compareTo) {
      const right = operand(asked.compareTo.fieldId, among);
      if (left.engine || right.engine) throw comparedColumns(left, right);
    }
    return {
      schemaVersion: v,
      kind: 'comparison',
      operator: asked.operator,
      left: field(left.fieldId),
      right:
        'fieldId' in asked.compareTo
          ? field(operand(asked.compareTo.fieldId, among).fieldId)
          : {
              schemaVersion: v,
              kind: 'literal',
              scalar: literal(left, asked.compareTo.value),
            },
    };
  };
  const used = new Set<string>();
  // The ID derives from the reason, so redrafting "Low stock" replaces it.
  const ruleIdOf = (kind: 'tone' | 'page_rule', reason: string) => {
    const first = `${namespace}:${kind}.custom_${slug(reason)}`;
    let ruleId = first;
    for (let n = 2; used.has(ruleId); n += 1) ruleId = `${first}_${String(n)}`;
    used.add(ruleId);
    return ruleId;
  };
  const partOf = (
    kind: 'field' | 'section' | 'button' | 'line' | 'lineTable' | 'lineCell',
    part: string | undefined,
  ) => {
    const listed = target.page?.[
      kind === 'field'
        ? 'fields'
        : kind === 'section'
          ? 'sections'
          : kind === 'button'
            ? 'buttons'
            : 'tables'
    ].find((one) => one.id === part);
    if (!listed)
      throw new Error(
        `Choose one of this page's own ${kind === 'field' ? 'fields' : kind === 'section' ? 'sections' : kind === 'button' ? 'buttons' : 'line tables'}.`,
      );
    return listed.id;
  };
  const toneRules = (draft.tones ?? []).map((tone) => {
    const ofList = tone.target === 'cell' || tone.target === 'row';
    if (ofList === !!target.page)
      throw new Error(
        target.page
          ? 'On a record page, colour a field, a section, a button, a line or a cell of a line.'
          : 'On a list, colour a cell or a whole row.',
      );
    const part = ofList ? undefined : partOf(tone.target as 'field', tone.part);
    const among =
      tone.target === 'line' || tone.target === 'lineCell'
        ? (target.lines?.[part!] ?? [])
        : target.operands;
    const when = conditionOf(tone, among);
    const [read] = conditionReads(when as Condition);
    const cell =
      tone.cellFieldId ?? (read?.kind === 'field' ? read.fieldId : '');
    const columns =
      tone.target === 'lineCell'
        ? target.page!.tables.find((one) => one.id === part)!.columns
        : target.columns.map((column) => ({ id: column.fieldId }));
    if (
      (tone.target === 'cell' || tone.target === 'lineCell') &&
      !columns.some((column) => column.id === cell)
    )
      throw new Error(
        `Colour a cell of a column the ${ofList ? 'list' : 'line table'} shows.`,
      );
    return {
      schemaVersion: v,
      ruleId: ruleIdOf('tone', tone.reason),
      target:
        tone.target === 'row'
          ? ({ schemaVersion: v, kind: 'listRow' } as const)
          : tone.target === 'cell'
            ? ({ schemaVersion: v, kind: 'listCell', fieldId: cell } as const)
            : tone.target === 'line'
              ? ({ schemaVersion: v, kind: 'lineRow', tableId: part! } as const)
              : tone.target === 'lineCell'
                ? ({
                    schemaVersion: v,
                    kind: 'lineCell',
                    tableId: part!,
                    fieldId: cell,
                  } as const)
                : placeOf(tone.target, part!),
      when,
      tone: tone.tone,
      reason: { schemaVersion: v, text: tone.reason },
    };
  });
  const states: StateRule[] = (draft.rules ?? []).map((rule) => ({
    schemaVersion: v,
    ruleId: ruleIdOf('page_rule', rule.reason),
    target:
      rule.target === 'lineTable'
        ? {
            schemaVersion: v,
            kind: 'lineTable',
            tableId: partOf('lineTable', rule.part),
          }
        : placeOf(rule.target, partOf(rule.target, rule.part)),
    when: conditionOf(rule, target.operands),
    effect: rule.effect,
    reason: { schemaVersion: v, text: rule.reason },
  }));
  const besides = (asked: {
    at?: string | undefined;
    beside?: string | undefined;
  }) => {
    if (!asked.beside)
      throw new Error('Say which section or field it stands beside.');
    return asked.at === 'section'
      ? ({ at: 'section', sectionId: partOf('section', asked.beside) } as const)
      : ({ at: 'field', fieldId: partOf('field', asked.beside) } as const);
  };
  const menus: ButtonMenu[] = (draft.menus ?? []).map((asked) => ({
    schemaVersion: v,
    menuId: slug(asked.name),
    label: { schemaVersion: v, text: asked.name },
    ...(asked.purpose && { purpose: asked.purpose }),
    ...(asked.icon && { icon: asked.icon }),
    ...(asked.at && asked.at !== 'bar' && { place: besides(asked) }),
  }));
  if (new Set(menus.map((one) => one.menuId)).size !== menus.length)
    throw new Error('Give each drop-down a name of its own.');
  const standing = byRule(
    draft.replaceSizing ? [] : (current?.menus ?? []),
    menus,
    (one) => one.menuId,
  );
  const menuOf = (name: string) => {
    const found = standing.find((one) => one.menuId === slug(name));
    if (!found)
      throw new Error(`There is no drop-down named ${name}; add it to menus.`);
    return found.menuId;
  };
  const buttons: ButtonLook[] = (draft.buttons ?? []).map((asked) => {
    const buttonId = partOf('button', asked.button);
    return {
      schemaVersion: v,
      buttonId,
      ...(asked.purpose && { purpose: asked.purpose }),
      ...(asked.icon && { icon: asked.icon }),
      ...(asked.at && {
        place:
          asked.at === 'section' || asked.at === 'field'
            ? {
                ...besides(asked),
                ...(asked.at === 'field' &&
                  asked.opens && { opens: true as const }),
              }
            : asked.at === 'menu'
              ? {
                  at: 'menu',
                  ...(asked.menu && { menuId: menuOf(asked.menu) }),
                }
              : asked.at === 'rows'
                ? { at: 'rows', ...(asked.row && { as: asked.row }) }
                : { at: 'bar' },
      }),
      ...(asked.onForm && { onForm: true as const }),
      ...(asked.goesTo && { goesTo: asked.goesTo }),
    };
  });
  const comesNext = (draft.nextSteps ?? []).map((asked) => {
    const stage = target.page?.stages.find((one) => one.id === asked.stage);
    if (!stage)
      throw new Error(
        'Choose one of the stages this page shows of its record.',
      );
    const offered = [
      ...(target.page?.buttons ?? []),
      ...(target.page?.listButtons ?? []),
    ];
    if (asked.buttons?.some((one) => !offered.some(({ id }) => id === one)))
      throw new Error(
        `Choose the next step at “${stage.label}” from the buttons of this record.`,
      );
    return { stage: asked.stage, buttons: asked.buttons };
  });
  const sizing = [
    ...(draft.replaceSizing ? [] : (current?.sizing ?? [])).filter((entry) => {
      switch (entry.kind) {
        case 'listColumn':
          return !draft.columns?.some((c) => c.fieldId === entry.fieldId);
        case 'formField':
          return !draft.fields?.some((f) => f.fieldId === entry.fieldId);
        // A drafted line table states its whole arrangement.
        case 'lineColumn':
        case 'lineTable':
          return !draft.lineTables?.some((t) => t.table === entry.tableId);
        default:
          return true;
      }
    }),
    ...(draft.fields ?? []).flatMap((one) => {
      const fieldId = partOf('field', one.fieldId);
      // Standard is how wide a field is that states nothing.
      return one.width === 'standard'
        ? []
        : [
            {
              schemaVersion: v,
              kind: 'formField' as const,
              fieldId,
              span: one.width,
            },
          ];
    }),
    ...(draft.lineTables ?? []).flatMap((one) => {
      const tableId = partOf('lineTable', one.table);
      const order = one.order ?? [];
      const hidden = one.hidden ?? [];
      return [
        ...(order.length || hidden.length
          ? [
              {
                schemaVersion: v,
                kind: 'lineTable' as const,
                tableId,
                order,
                hidden,
              },
            ]
          : []),
        ...(one.widths ?? []).map((column) => ({
          schemaVersion: v,
          kind: 'lineColumn' as const,
          tableId,
          fieldId: column.fieldId,
          width: column.width,
          overflow: column.overflow ?? ('wrap' as const),
        })),
      ];
    }),
    ...(draft.columns ?? []).map((column) => {
      if (!target.columns.some((c) => c.fieldId === column.fieldId))
        throw new Error('Size a column the list shows.');
      return {
        schemaVersion: v,
        kind: 'listColumn' as const,
        fieldId: column.fieldId,
        width: column.width,
        overflow: column.overflow ?? 'wrap',
        ...(column.bar && { bar: column.bar }),
      };
    }),
  ];
  // The rules this draft keeps, after `remove`: a drafted rule is appended
  // unless one of these has its ID, so a removed rule that is redrafted (to
  // relist the bands in a new order) comes back instead of being dropped.
  const stays = (rule: { readonly reason: { readonly text: string } }) =>
    !(draft.remove ?? []).some(
      (reason) => reason.toLowerCase() === rule.reason.text.toLowerCase(),
    );
  const kept = (current?.toneRules ?? []).filter(stays);
  const nextStates = byRule(
    (current?.states ?? []).filter(stays),
    states,
    (rule) => rule.ruleId,
  );
  const nextButtons = byRule(
    current?.buttons ?? [],
    buttons,
    (one) => one.buttonId,
  ).filter(
    (one) => one.purpose || one.icon || one.place || one.onForm || one.goesTo,
  );
  const nextSteps = byRule<NextStepChoice>(
    (current?.nextSteps ?? []).filter(
      (one) =>
        !comesNext.some(
          ({ stage, buttons: next }) => stage === one.stateId && !next,
        ),
    ),
    comesNext.flatMap(({ stage, buttons: next }) =>
      next ? [{ schemaVersion: v, stateId: stage, buttons: next }] : [],
    ),
    (one) => one.stateId,
  );
  const inUse = (menu: ButtonMenu) =>
    nextButtons.some(
      (one) => one.place?.at === 'menu' && one.place.menuId === menu.menuId,
    );
  const unused = menus.find((menu) => !inUse(menu));
  if (unused)
    throw new Error(`Put at least one button in ${unused.label.text}.`);
  const nextMenus = standing.filter(inUse);
  const labels = draft.labels ?? current?.labels;
  const patch: PresentationRevisionPatch = {
    kind: 'addPresentationRevision',
    schemaVersion: v,
    version: 1,
    surface: target.surfaceId,
    revisionId: randomUUID(),
    predecessor: target.revisionId,
    status: draft.retire ? 'retired' : 'active',
    // Earlier rules win, so an edited rule keeps its place and only a new
    // rule ID is appended: redrafting one threshold never reorders the bands.
    toneRules: byRule<ToneRule>(kept, toneRules, (rule) => rule.ruleId),
    sizing,
    density: draft.density ?? current?.density ?? null,
    viewDensity: current?.viewDensity ?? [],
    ...(labels && labels !== 'standard' ? { labels } : {}),
    ...(nextButtons.length ? { buttons: nextButtons } : {}),
    ...(nextMenus.length ? { menus: nextMenus } : {}),
    ...(nextStates.length ? { states: nextStates } : {}),
    ...(nextSteps.length ? { nextSteps } : {}),
  };
  if (draft.retire) {
    if (target.current?.status !== 'active')
      throw new Error('There is no presentation to retire.');
    return {
      ...target.current,
      kind: 'addPresentationRevision',
      revisionId: patch.revisionId,
      predecessor: target.revisionId,
      status: 'retired',
    };
  }
  for (const rule of [...patch.toneRules, ...(patch.states ?? [])])
    bindToneCondition(
      'tableId' in rule.target && rule.target.kind !== 'lineTable'
        ? (target.lines?.[rule.target.tableId] ?? [])
        : target.operands,
      rule.ruleId,
      rule.when,
    );
  return PresentationRevisionPatchSchema.parse(patch);
}

/**
 * Presentation revisions a later revision of the same list replaces in the
 * chain: upgrade replay checks these by identity only (rule 10), as Board and
 * Report do, so a value only a superseded revision read never refuses an
 * upgrade.
 */
export function supersededPresentations(
  chain: readonly { kind: string; patches?: readonly unknown[] }[],
): Set<string> {
  const latest = new Map<string, string>();
  const superseded = new Set<string>();
  for (const change of chain)
    for (const item of (change.kind === 'changeSet'
      ? change.patches!
      : [change]) as {
      kind: string;
      surface?: string;
      revisionId?: string;
    }[]) {
      if (item.kind !== 'addPresentationRevision') continue;
      const previous = latest.get(item.surface!);
      if (previous) superseded.add(previous);
      latest.set(item.surface!, item.revisionId!);
    }
  return superseded;
}

/**
 * Replay on another base (ADR-0085 A20 structural checks): every chosen ID must
 * still be on the list with a compatible type. A removed value names its ID
 * and the rule stops applying; a label change is not seen at all.
 */
export function presentationReplayProblem(
  def: PresentationSource,
  patch: PresentationRevisionPatch,
): { subject: string; message: string } | null {
  if (patch.status === 'retired') return null;
  const surface = def.surfaces.find((s) => s.surfaceId === patch.surface);
  if (!surface) return { subject: patch.surface, message: 'retired list' };
  const operands = presentationOperands(def, surface);
  const ofLines = (tableId: string) => {
    const source = lineSource(surface, tableId);
    return source ? presentationOperands(def, source) : [];
  };
  const places = new Set(
    surfacePlacements(def, surface).map((place) => placementKey(place)),
  );
  try {
    for (const rule of [...patch.toneRules, ...(patch.states ?? [])])
      bindToneCondition(
        [
          ...(rule.target.kind === 'lineRow' || rule.target.kind === 'lineCell'
            ? ofLines(rule.target.tableId)
            : operands),
          ...typedByRule(surface, rule.when),
        ],
        rule.ruleId,
        rule.when,
      );
  } catch (error) {
    if (error instanceof PresentationProblem)
      return { subject: error.subject, message: error.message };
    throw error;
  }
  const parts = pageParts(def, surface);
  const columns = new Set(
    (
      (surface.list as { columns?: { field: string }[] } | undefined)
        ?.columns ?? []
    ).map((c) => c.field),
  );
  for (const entry of patch.sizing) {
    if (entry.kind === 'listColumn' && !columns.has(entry.fieldId))
      return { subject: entry.fieldId, message: 'removed column' };
    if (
      entry.kind === 'formField' &&
      !parts.fields.some((one) => one.id === entry.fieldId)
    )
      return { subject: entry.fieldId, message: 'removed field' };
    if (entry.kind !== 'lineColumn' && entry.kind !== 'lineTable') continue;
    const table = parts.tables.find((one) => one.id === entry.tableId);
    if (!table)
      return { subject: entry.tableId, message: 'removed line table' };
    const gone = (
      entry.kind === 'lineColumn'
        ? [entry.fieldId]
        : [...entry.order, ...entry.hidden]
    ).find((one) => !table.columns.some((column) => column.id === one));
    if (gone) return { subject: gone, message: 'removed column' };
  }
  for (const rule of [...patch.toneRules, ...(patch.states ?? [])])
    if (
      rule.target.kind !== 'listRow' &&
      !places.has(placementKey(rule.target))
    )
      return {
        subject:
          'fieldId' in rule.target
            ? rule.target.fieldId
            : 'buttonId' in rule.target
              ? rule.target.buttonId
              : 'sectionId' in rule.target
                ? rule.target.sectionId
                : 'tableId' in rule.target
                  ? rule.target.tableId
                  : rule.ruleId,
        message: 'removed part',
      };
  for (const look of patch.buttons ?? [])
    if (!parts.buttons.some((one) => one.id === look.buttonId))
      return { subject: look.buttonId, message: 'removed button' };
  const steps = new Set(
    [...parts.buttons, ...parts.listButtons].map((one) => one.id),
  );
  for (const next of patch.nextSteps ?? []) {
    if (!parts.stages.some((one) => one.id === next.stateId))
      return { subject: next.stateId, message: 'removed stage' };
    const gone = next.buttons.find((one) => !steps.has(one));
    if (gone) return { subject: gone, message: 'removed button' };
  }
  for (const { place } of [...(patch.buttons ?? []), ...(patch.menus ?? [])]) {
    if (
      place?.at === 'field' &&
      !parts.fields.some((one) => one.id === place.fieldId)
    )
      return { subject: place.fieldId, message: 'removed field' };
    if (
      place?.at === 'section' &&
      !parts.sections.some((one) => one.id === place.sectionId)
    )
      return { subject: place.sectionId, message: 'removed section' };
  }
  return null;
}
