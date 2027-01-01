import { z } from 'zod';

import { LABEL_PLACES } from './company-look.js';
import { LayoutTextSchema } from './layout.js';
import type { ValidationPredicate } from './formula-validation.js';

/**
 * UI-CUSTOM-1 slice 1: the declared presentation of a surface (MIGRATION-RULE
 * rules 16 and 17). Its most general form is "a condition on any value the
 * surface already reads drives a semantic tone at any placement", plus
 * declared sizing by stable field ID. The placement vocabulary is closed and
 * versioned and names every surface kind now; a release renders only the
 * placements in `RENDERED_*` and refuses the rest by name, so a later slice
 * widens the rendered set without changing the stored member.
 *
 * Everything is declared from closed vocabularies: the four STATUS_ROLES plus
 * `neutral`, named widths, spans and densities. No colour, CSS or script.
 */
export const PRESENTATION_READER = 47;
/** SCREENS-UPGRADE-1: a column drawn as a bar, which an older reader refuses. */
export const PRESENTATION_BAR_SURFACE_READER = 278;
/**
 * SCREENS-UPGRADE-1: a record page's own look: field widths, line columns,
 * buttons, and what is hidden, greyed out or coloured when something is true.
 */
export const PRESENTATION_PAGE_SURFACE_READER = 282;
/**
 * NEXT-STEP-1: which button a company says comes next at a stage, and a button
 * after which a person stands on what it made. Provisional; renumbered at the join.
 */
export const PRESENTATION_NEXT_SURFACE_READER = 426;
export const PRESENTATION_MEMBER_VERSION = 1;

export const PLACEMENT_KINDS = [
  'formHeader',
  'formSection',
  'field',
  'listToolbar',
  'listRow',
  'listCell',
  'lineTableToolbar',
  'lineRow',
  'lineCell',
  'boardCard',
  'metricCard',
  'homeSection',
  'button',
  'lineTable',
] as const;
export type PlacementKind = (typeof PLACEMENT_KINDS)[number];

/** The placements a tone may target; buttons (slice 2) use the others too. */
export const TONE_PLACEMENTS = [
  'field',
  'formSection',
  'button',
  'listCell',
  'listRow',
  'lineRow',
  'lineCell',
  'boardCard',
  'metricCard',
] as const satisfies readonly PlacementKind[];
/** What this release renders. Slices 3 and 4 widen this set. */
export const RENDERED_TONE_PLACEMENTS: ReadonlySet<string> = new Set([
  'listCell',
  'listRow',
  'field',
  'formSection',
  'button',
  'lineRow',
  'lineCell',
]);

/** The closed STATUS_ROLES plus `neutral` (a status with no role). */
export const TONES = [
  'success',
  'attention',
  'blocked',
  'inProgress',
  'neutral',
] as const;
export type Tone = (typeof TONES)[number];

export const COLUMN_WIDTHS = ['narrow', 'normal', 'wide', 'auto'] as const;
export const COLUMN_OVERFLOWS = ['wrap', 'truncate'] as const;
export const FIELD_SPANS = ['full', 'half', 'third', 'quarter'] as const;
export const FIELD_HEIGHTS = ['small', 'medium', 'large'] as const;
export const CARD_SIZES = ['small', 'medium', 'large'] as const;
export const DENSITIES = ['comfortable', 'compact'] as const;
/** Sizing targets this release renders. Cards: slice 4. */
export const RENDERED_SIZING: ReadonlySet<string> = new Set([
  'listColumn',
  'formField',
  'lineColumn',
  'lineTable',
]);

/**
 * What a button is for, never how it is painted: the application gives each
 * its own colours, so a dangerous one looks the same on every page.
 */
export const BUTTON_PURPOSES = ['main', 'ordinary', 'quiet', 'danger'] as const;
export type ButtonPurpose = (typeof BUTTON_PURPOSES)[number];
export const BUTTON_ICONS = [
  'check',
  'cross',
  'plus',
  'edit',
  'print',
  'send',
  'calendar',
  'clock',
  'truck',
  'box',
  'invoice',
  'person',
  'phone',
  'flag',
  'wrench',
  'arrow',
  'lock',
] as const;
export type ButtonIcon = (typeof BUTTON_ICONS)[number];
/** The buttons every record page has, beside those with an ID of their own. */
export const PAGE_BUTTONS = ['edit', 'create', 'archive'] as const;
export const MAX_BUTTON_LOOKS = 24;
export const MAX_STATE_RULES = 24;
export const MAX_BUTTON_MENUS = 6;
/** Stages a page says a next step for: as many as a record type may have. */
export const MAX_NEXT_STAGES = 12;
/** The first of these that a person may press now is the next step. */
export const MAX_NEXT_BUTTONS = 4;

/**
 * The shared CONDITION block is the ADR-0076 kernel unchanged: comparisons,
 * field versus field, literals, presence, and all / any / not. Context values
 * a later consumer needs (saved-view filters, button visibility) enter as
 * `field` operands with these reserved runtime IDs, so neither the operand
 * union nor the stored member is reshaped to add them: a date range is
 * `all` of two comparisons; "this week" compares with the week bounds; "me"
 * equals the current principal. The kernel already binds the business date
 * for validation. A tone rule in this release refuses every context operand by
 * name (`bindToneCondition`); each consumer admits the ones it can bind.
 */
export const CONTEXT_OPERAND_IDS = {
  today: 'northstar.runtime:field.business_date',
  weekStart: 'northstar.runtime:field.business_week_start',
  weekEnd: 'northstar.runtime:field.business_week_end',
  monthStart: 'northstar.runtime:field.business_month_start',
  monthEnd: 'northstar.runtime:field.business_month_end',
  currentUser: 'northstar.runtime:field.current_principal',
  // X6 W5: the record the signed-in person's account is linked to.
  currentRecord: 'northstar.runtime:field.current_linked_record',
} as const;
/**
 * The operands a saved view's filter value may be, instead of a literal: the
 * server resolves them for each viewer. A request never carries the resolved
 * value, and a client-supplied one is refused.
 */
export const VIEWER_OPERAND_IDS = Object.freeze([
  CONTEXT_OPERAND_IDS.currentUser,
  CONTEXT_OPERAND_IDS.currentRecord,
] as const);
export type ViewerOperandId = (typeof VIEWER_OPERAND_IDS)[number];
export function isViewerOperand(value: unknown): value is ViewerOperandId {
  return (
    typeof value === 'string' &&
    (VIEWER_OPERAND_IDS as readonly string[]).includes(value)
  );
}
/** Whether a saved view narrows to the viewer: some filter value is an operand. */
export function isViewerBoundView(view: {
  readonly filters?: readonly { readonly value: string }[];
}): boolean {
  return (view.filters ?? []).some((filter) => isViewerOperand(filter.value));
}
export const CONTEXT_OPERANDS: ReadonlySet<string> = new Set(
  Object.values(CONTEXT_OPERAND_IDS),
);

export const MAX_TONE_RULES = 24;
export const MAX_SIZING_ENTRIES = 48;

export { LABEL_PLACES };

const version = z.literal('v6');
const id = z
  .string()
  .min(5)
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );
const sectionId = z.string().min(1).max(512);
export const ButtonIdSchema = z.union([z.enum(PAGE_BUTTONS), id]);

const placement = {
  formHeader: z.strictObject({
    schemaVersion: version,
    kind: z.literal('formHeader'),
  }),
  formSection: z.strictObject({
    schemaVersion: version,
    kind: z.literal('formSection'),
    sectionId,
  }),
  field: z.strictObject({
    schemaVersion: version,
    kind: z.literal('field'),
    fieldId: id,
  }),
  listToolbar: z.strictObject({
    schemaVersion: version,
    kind: z.literal('listToolbar'),
  }),
  listRow: z.strictObject({
    schemaVersion: version,
    kind: z.literal('listRow'),
  }),
  listCell: z.strictObject({
    schemaVersion: version,
    kind: z.literal('listCell'),
    fieldId: id,
  }),
  lineTableToolbar: z.strictObject({
    schemaVersion: version,
    kind: z.literal('lineTableToolbar'),
    tableId: sectionId,
  }),
  lineRow: z.strictObject({
    schemaVersion: version,
    kind: z.literal('lineRow'),
    tableId: sectionId,
  }),
  lineCell: z.strictObject({
    schemaVersion: version,
    kind: z.literal('lineCell'),
    tableId: sectionId,
    fieldId: id,
  }),
  boardCard: z.strictObject({
    schemaVersion: version,
    kind: z.literal('boardCard'),
  }),
  metricCard: z.strictObject({
    schemaVersion: version,
    kind: z.literal('metricCard'),
    metricId: sectionId,
  }),
  homeSection: z.strictObject({
    schemaVersion: version,
    kind: z.literal('homeSection'),
    slotId: sectionId,
  }),
  button: z.strictObject({
    schemaVersion: version,
    kind: z.literal('button'),
    buttonId: ButtonIdSchema,
  }),
  lineTable: z.strictObject({
    schemaVersion: version,
    kind: z.literal('lineTable'),
    tableId: sectionId,
  }),
} as const satisfies Record<PlacementKind, z.ZodType>;

/** A placement by canonical IDs, never labels. */
export const PlacementSchema = z.discriminatedUnion('kind', [
  placement.formHeader,
  placement.formSection,
  placement.field,
  placement.listToolbar,
  placement.listRow,
  placement.listCell,
  placement.lineTableToolbar,
  placement.lineRow,
  placement.lineCell,
  placement.boardCard,
  placement.metricCard,
  placement.homeSection,
  placement.button,
  placement.lineTable,
]);
export type Placement = z.infer<typeof PlacementSchema>;

export const TonePlacementSchema = z.discriminatedUnion('kind', [
  placement.field,
  placement.formSection,
  placement.button,
  placement.listCell,
  placement.listRow,
  placement.lineRow,
  placement.lineCell,
  placement.boardCard,
  placement.metricCard,
]);
export type TonePlacement = z.infer<typeof TonePlacementSchema>;

/** What a rule may hide; a field and a button may be greyed out instead. */
export const StatePlacementSchema = z.discriminatedUnion('kind', [
  placement.field,
  placement.formSection,
  placement.button,
  placement.lineTable,
]);
export type StatePlacement = z.infer<typeof StatePlacementSchema>;

const menuId = z.string().regex(/^[a-z0-9][a-z0-9_]{0,59}$/u);
/**
 * A drop-down of the page's own: several buttons under one name, in the bar
 * unless it stands in a section or beside a field.
 */
export const ButtonMenuSchema = z.strictObject({
  schemaVersion: version,
  menuId,
  label: LayoutTextSchema,
  purpose: z.enum(BUTTON_PURPOSES).optional(),
  icon: z.enum(BUTTON_ICONS).optional(),
  place: z
    .discriminatedUnion('at', [
      z.strictObject({ at: z.literal('section'), sectionId }),
      z.strictObject({ at: z.literal('field'), fieldId: id }),
    ])
    .optional(),
});
export type ButtonMenu = z.infer<typeof ButtonMenuSchema>;

/**
 * One button's look. `place` is one of the page's own places, never a
 * position in pixels: beside a field, at the end of a section, in the bar, in
 * the More menu, or on every row that lists these records.
 */
export const ButtonLookSchema = z.strictObject({
  schemaVersion: version,
  buttonId: ButtonIdSchema,
  purpose: z.enum(BUTTON_PURPOSES).optional(),
  icon: z.enum(BUTTON_ICONS).optional(),
  place: z
    .discriminatedUnion('at', [
      z.strictObject({ at: z.literal('bar') }),
      // Without a name it is the page's own "…" menu.
      z.strictObject({ at: z.literal('menu'), menuId: menuId.optional() }),
      // Unsaid, a row shows its first two and folds the others into "…".
      z.strictObject({
        at: z.literal('rows'),
        as: z.enum(['button', 'menu']).optional(),
      }),
      z.strictObject({ at: z.literal('section'), sectionId }),
      z.strictObject({
        at: z.literal('field'),
        fieldId: id,
        /** The field's value itself is pressed, and opens what the button does. */
        opens: z.literal(true).optional(),
      }),
    ])
    .optional(),
  /** It is also in the "…" menu of the record's own edit form. */
  onForm: z.literal(true).optional(),
  /** Where it made exactly one record, the person stands on that one. */
  goesTo: z.literal('made').optional(),
});
export type ButtonLook = z.infer<typeof ButtonLookSchema>;

/**
 * NEXT-STEP-1: what comes next while the record stands at a stage: the first of
 * these buttons that the person may press then. None at all says that there is
 * no next step. A stage that is not named is worked out by the page itself.
 */
export const NextStepSchema = z.strictObject({
  schemaVersion: version,
  stateId: id,
  buttons: z.array(ButtonIdSchema).max(MAX_NEXT_BUTTONS),
});
export type NextStepChoice = z.infer<typeof NextStepSchema>;

export const SizingSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    schemaVersion: version,
    kind: z.literal('listColumn'),
    fieldId: id,
    width: z.enum(COLUMN_WIDTHS),
    overflow: z.enum(COLUMN_OVERFLOWS),
    /** A whole or decimal number read as a percentage, drawn as a bar. */
    bar: z.literal('percent').optional(),
  }),
  z.strictObject({
    schemaVersion: version,
    kind: z.literal('formField'),
    fieldId: id,
    span: z.enum(FIELD_SPANS),
    height: z.enum(FIELD_HEIGHTS).optional(),
  }),
  z.strictObject({
    schemaVersion: version,
    kind: z.literal('card'),
    size: z.enum(CARD_SIZES),
  }),
  z.strictObject({
    schemaVersion: version,
    kind: z.literal('lineColumn'),
    tableId: sectionId,
    fieldId: id,
    width: z.enum(COLUMN_WIDTHS),
    overflow: z.enum(COLUMN_OVERFLOWS),
  }),
  /**
   * A line table's columns: those named first, in this order, the rest after
   * them. A hidden one leaves the table; where lines are typed it waits under
   * More, so nothing a person must fill is ever out of reach.
   */
  z.strictObject({
    schemaVersion: version,
    kind: z.literal('lineTable'),
    tableId: sectionId,
    order: z.array(id).max(40),
    hidden: z.array(id).max(40),
  }),
]);
export type Sizing = z.infer<typeof SizingSchema>;

/** The field-type pins a compiled rule carries, as ADR-0076 bindings do. */
export const PresentationOperandTypeSchema = z.union([
  z.strictObject({
    kind: z.enum(['text', 'boolean', 'integer', 'date']),
  }),
  z.strictObject({
    kind: z.literal('decimal'),
    precision: z.int().min(1).max(38),
    scale: z.int().min(0).max(18),
    currency: z.string().min(3).max(3).nullable(),
    unit: id.nullable(),
  }),
]);
export type PresentationOperandType = z.infer<
  typeof PresentationOperandTypeSchema
>;

/**
 * The member body. `predicate` is the ADR-0076 condition kernel's schema, so a
 * tone reuses the validation language rather than a new one.
 */
export function surfacePresentationRevisionSchema(
  predicate: z.ZodType<ValidationPredicate>,
) {
  const toneRule = z.strictObject({
    schemaVersion: version,
    ruleId: id,
    target: TonePlacementSchema,
    when: predicate,
    tone: z.enum(TONES),
    /** The word shown and the accessible reason ("Short of stock"). */
    reason: LayoutTextSchema,
  });
  /**
   * It changes what a person sees, never what they may do: the server judges
   * every button and field again by its own rules.
   */
  const stateRule = z.strictObject({
    schemaVersion: version,
    ruleId: id,
    target: StatePlacementSchema,
    when: predicate,
    effect: z.enum(['hide', 'disable']),
    /** Shown beside what is greyed out ("Already invoiced"). */
    reason: LayoutTextSchema,
  });
  return z.strictObject({
    schemaVersion: version,
    version: z.literal(PRESENTATION_MEMBER_VERSION),
    surface: id,
    revisionId: z.uuid(),
    predecessor: z.uuid().nullable(),
    status: z.enum(['active', 'retired']),
    toneRules: z.array(toneRule).max(MAX_TONE_RULES),
    sizing: z.array(SizingSchema).max(MAX_SIZING_ENTRIES),
    density: z.enum(DENSITIES).nullable(),
    viewDensity: z
      .array(
        z.strictObject({
          viewId: id,
          density: z.enum(DENSITIES),
        }),
      )
      .max(8),
    /** Where the page's field names stand, when not as the application's. */
    labels: z.enum(LABEL_PLACES).optional(),
    /** Only on a record page, and only when it states any. */
    buttons: z.array(ButtonLookSchema).min(1).max(MAX_BUTTON_LOOKS).optional(),
    menus: z.array(ButtonMenuSchema).min(1).max(MAX_BUTTON_MENUS).optional(),
    states: z.array(stateRule).min(1).max(MAX_STATE_RULES).optional(),
    nextSteps: z.array(NextStepSchema).min(1).max(MAX_NEXT_STAGES).optional(),
  });
}
export type SurfacePresentationRevision = z.infer<
  ReturnType<typeof surfacePresentationRevisionSchema>
>;
export type ToneRule = SurfacePresentationRevision['toneRules'][number];
export type StateRule = NonNullable<
  SurfacePresentationRevision['states']
>[number];

/** The compiled surface key: the member, plus pinned operand types per rule. */
export function compiledPresentationSchema(
  revision: ReturnType<typeof surfacePresentationRevisionSchema>,
) {
  return z.strictObject({
    revision,
    operands: z
      .record(id, z.record(id, PresentationOperandTypeSchema))
      .optional(),
    /** Rules or sizes that stopped applying on this base, by affected ID. */
    inert: z
      .array(
        z.strictObject({
          id: z.string().min(1).max(512),
          subject: z.string().min(1).max(512),
          reason: z.string().min(1).max(400),
        }),
      )
      .optional(),
  });
}
