import { type Asked, mustBeGiven } from './older-may-lack.js';
import {
  conditionSchema,
  PLAIN_CONDITION_SCALARS,
  type Condition,
} from './condition.js';
import { z } from 'zod';
import type { CalculatedDisplayField } from './calculated-display-schema.js';
import { canonicalize, canonicalizeAndHash } from './canonicalize.js';
import {
  MAX_PAGE_MEMBERS,
  MAX_PARTS,
  PAGE_MEMBER,
  RecordPartSchema,
} from './record-parts.js';
import type {
  SurfaceComposition,
  SurfaceDocumentEditor,
  SurfaceForm,
} from './schemas.js';

export const LAYOUT_SURFACE_READER = 28;
export const LAYOUT_READER = LAYOUT_SURFACE_READER;
export const REPLAYED_LAYOUT_SURFACE_READER = 34;
export const REPLAYED_LAYOUT_READER = REPLAYED_LAYOUT_SURFACE_READER;
/** FILL-FROM-FILE-2: a form layout that hides "Fill from file". */
export const LAYOUT_FILL_SURFACE_READER = 147;
/** SCREENS-UPGRADE-1: a form that shows a field only for some answers. */
export const LAYOUT_SHOW_WHEN_SURFACE_READER = 281;
/** RECORD-PARTS-1: a record page that holds parts an engine fills. An older
 * runtime refuses the key. Provisional; renumbered at integration. */
export const LAYOUT_PARTS_SURFACE_READER = 276;
/** ROLE-SHARED-2: a form that asks whether the name is there already. An older
 * runtime refuses the key. Provisional; renumbered at integration. */
export const LAYOUT_SAME_NAME_SURFACE_READER = 290;
/** TOTALS-LINE-1: a part with a total of each of its rows. An older runtime
 * would draw a dash there. Provisional; renumbered at integration. */
export const LAYOUT_TOTALS_SURFACE_READER = 301;
/** The two orders are in no shipped application. They stay for a stored release
 * from before, which is read and checked again with its own changes. */
export const CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS = [
  'item',
  'location',
  'party',
  'purchase_order',
  'sales_order',
] as const;
/** A record type Customize may extend: one the owner built, or a built-in
 * whose engine ignores the added fields. */
export function isCustomizableRecordType(entityId: string): boolean {
  const local = entityId.split(':entity.')[1] ?? '';
  return (
    local.startsWith('custom_') ||
    (CUSTOMIZABLE_FIRST_PARTY_ENTITY_LOCALS as readonly string[]).includes(
      local,
    )
  );
}
export const LayoutModeSchema = z.enum(['create', 'edit', 'detail']);
export const LayoutTextSchema = z.strictObject({
  schemaVersion: z.literal('v6'),
  text: z.string().trim().min(1).max(240),
});
const id = z.string().min(1).max(512);
const memberSchema = z.strictObject({
  id,
  binding: id,
  bindingType: id,
  contractDigest: z.string().regex(/^[a-f0-9]{64}$/u),
  editorInput: z.boolean(),
  label: LayoutTextSchema,
  required: z.boolean(),
  tier: z.enum(['always', 'progressive']),
  visibility: z.literal('shown'),
});
const sectionSchema = z.strictObject({
  id,
  label: LayoutTextSchema,
  fields: z.array(memberSchema).max(256),
});
/** The one language of conditions, where no canonical schema is at hand. */
export const LayoutConditionSchema = conditionSchema(PLAIN_CONDITION_SCALARS);
export const LayoutBodySchema = z.strictObject({
  schemaVersion: z.literal('v6'),
  surfaceId: id,
  mode: LayoutModeSchema,
  slotId: id,
  sections: z.array(sectionSchema).min(1).max(40),
  blocks: z
    .array(
      z.strictObject({
        id,
        slotId: id,
        label: LayoutTextSchema,
        kind: z.enum(['progression', 'children']),
      }),
    )
    .max(2),
  order: z
    .array(id)
    .min(1)
    .max(42 + MAX_PARTS + MAX_PAGE_MEMBERS),
  /** Present only when the owner hid "Fill from file" on this form. */
  fillFromFile: z.literal(false).optional(),
  /** ROLE-SHARED-2: present only where the company's form asks, when it is
   * saved, whether a record that is called the same is there already. */
  sameName: z.literal(true).optional(),
  /**
   * SCREENS-UPGRADE-1: optional fields the form shows only while another field
   * of it has one of these answers. It arranges a form and guards nothing: a
   * field with a value always shows, and so does every field without a script.
   */
  showWhen: z
    .array(
      z.union([
        z.strictObject({ field: id, when: LayoutConditionSchema }),
        // As it was first written; a saved design that holds it is still read.
        z.strictObject({
          field: id,
          on: id,
          values: z.array(z.string().min(1).max(512)).min(1).max(64),
        }),
      ]),
    )
    .min(1)
    .max(64)
    .optional(),
  /** RECORD-PARTS-1: what the system knows, where the company placed it.
   * Absent until a company arranges a part: until then the defaults speak. */
  parts: z.array(RecordPartSchema).max(MAX_PARTS).optional(),
});
export type LayoutShowWhen = NonNullable<
  z.infer<typeof LayoutBodySchema>['showWhen']
>[number];
/** The kinds of field another field may wait on. */
export const SHOW_WHEN_KINDS = ['enumFieldType', 'booleanFieldType'];
export const declaresShowWhen = (surfaces: readonly object[]) =>
  surfaces.some((surface) =>
    (surface as { layouts?: readonly SurfaceLayout[] }).layouts?.some(
      (layout) => !!layout.body.showWhen,
    ),
  );
const NODE = { schemaVersion: 'v6' as const };
/** The condition that another field of the form has one of these answers. */
export function showWhenCondition(
  on: string,
  values: readonly string[],
  yesNo: boolean,
): Condition {
  const terms = values.map((value): Condition => ({
    ...NODE,
    kind: 'comparison',
    operator: 'equal',
    left: { ...NODE, kind: 'field', fieldId: on, select: 'value' },
    right: {
      ...NODE,
      kind: 'literal',
      scalar: yesNo
        ? { kind: 'boolean', value: value === 'true' }
        : { kind: 'text', value },
    },
  }));
  return terms.length === 1 ? terms[0]! : { ...NODE, kind: 'any', terms };
}
/**
 * Which answers of which field a rule asks for, however it is written; null
 * for a condition the form cannot follow while somebody fills it in.
 */
export function showWhenAnswers(
  rule: LayoutShowWhen | { readonly when: Condition },
): { readonly on: string; readonly values: readonly string[] } | null {
  if (!('when' in rule)) return rule;
  const terms = rule.when.kind === 'any' ? rule.when.terms : [rule.when];
  const answers = terms.map((term) =>
    term.kind === 'comparison' &&
    term.operator === 'equal' &&
    term.left.kind === 'field' &&
    term.left.select === 'value' &&
    term.right.kind === 'literal' &&
    (term.right.scalar.kind === 'text' || term.right.scalar.kind === 'boolean')
      ? { on: term.left.fieldId, value: String(term.right.scalar.value) }
      : null,
  );
  const on = answers[0]?.on;
  return on !== undefined && answers.every((one) => one?.on === on)
    ? { on, values: answers.map((one) => one!.value) }
    : null;
}
function showWhenProblem(body: LayoutBody): string | null {
  const rules = body.showWhen;
  if (!rules) return null;
  const fields = new Map(
    body.sections.flatMap((s) => s.fields.map((f) => [f.id, f] as const)),
  );
  if (body.mode === 'detail' || [...fields.values()].some((f) => f.editorInput))
    return 'Only the fields of a plain form can wait for an answer.';
  if (new Set(rules.map((r) => r.field)).size !== rules.length)
    return 'A field waits for one other field.';
  for (const rule of rules) {
    const field = fields.get(rule.field);
    const asked = showWhenAnswers(rule);
    if (!asked)
      return 'A field waits for one or several answers of one other field of its form.';
    const on = fields.get(asked.on);
    if (!field || !on) return 'Both fields must stand on this form.';
    if (field.required)
      return `${field.label.text} must be filled in, so it always shows.`;
    if (!SHOW_WHEN_KINDS.includes(on.bindingType))
      return `${on.label.text} is no list of choices and no yes or no.`;
    if (rules.some((r) => r.field === asked.on))
      return `${on.label.text} itself shows only sometimes. Choose a field that always shows.`;
    if (new Set(asked.values).size !== asked.values.length)
      return 'Choose each answer once.';
  }
  return null;
}
/** Whether any stored layout says so; the reader that knows it must serve it. */
export const hidesFillFromFile = (surfaces: readonly object[]) =>
  surfaces.some((surface) =>
    (surface as { layouts?: readonly SurfaceLayout[] }).layouts?.some(
      (layout) => layout.body.fillFromFile === false,
    ),
  );
export const asksSameName = (surfaces: readonly object[]) =>
  surfaces.some((surface) =>
    (surface as { layouts?: readonly SurfaceLayout[] }).layouts?.some(
      (layout) => layout.body.sameName === true,
    ),
  );
export const SurfaceLayoutSchema = z.strictObject({
  placementRuleVersion: z.literal(1).optional(),
  revisionId: z.uuid(),
  resultLayoutDigest: z.string().regex(/^[a-f0-9]{64}$/u),
  body: LayoutBodySchema,
});
export type LayoutBody = z.infer<typeof LayoutBodySchema>;
export type SurfaceLayout = z.infer<typeof SurfaceLayoutSchema>;
export type LayoutMode = LayoutBody['mode'];
type Field = LayoutBody['sections'][number]['fields'][number];
export const layoutText = (text: string) => ({
  schemaVersion: 'v6' as const,
  text,
});
export const layoutDigest = (value: unknown) =>
  canonicalizeAndHash(value).contentHash;

type Row = Record<string, unknown>;
export interface LayoutDefinition {
  readonly fields: readonly Row[];
  readonly surfaces: readonly Row[];
  readonly queries: readonly Row[];
  readonly operations?: readonly Row[];
  readonly relations?: readonly Row[];
  readonly languageVersion?: string;
  readonly calculatedDisplayFields?:
    readonly CalculatedDisplayField[] | undefined;
}
const ref = (value: unknown) =>
  (value as { targetId?: string } | undefined)?.targetId;
const byOrder = (a: { orderKey: number }, b: { orderKey: number }) =>
  a.orderKey - b.orderKey;
export const baseLayout = (
  def: LayoutDefinition,
  surface: Row,
  mode: LayoutMode,
  contracts?: Map<string, Record<string, unknown>>,
): LayoutBody | null => bodyOf(def, surface, mode, contracts, false);

/**
 * RECORD-PARTS-1: the page a company can arrange. Where the fields of a type
 * are not its own to arrange (a line, a built-in record) `closed` is true: such
 * a page takes parts and their place, and its sections stay as they are.
 */
export function pageLayout(
  def: LayoutDefinition,
  surface: Row,
  mode: LayoutMode,
  contracts?: Map<string, Record<string, unknown>>,
): { readonly body: LayoutBody; readonly closed: boolean } | null {
  const body = baseLayout(def, surface, mode, contracts);
  if (body) return { body, closed: false };
  const closed =
    mode === 'detail' ? bodyOf(def, surface, mode, contracts, true) : null;
  return closed && { body: closed, closed: true };
}

function bodyOf(
  def: LayoutDefinition,
  surface: Row,
  mode: LayoutMode,
  contracts: Map<string, Record<string, unknown>> | undefined,
  /** Also a page whose fields nobody arranges. */
  closed: boolean,
): LayoutBody | null {
  if (
    def.languageVersion !== 'v6' ||
    surface.archetype !== 'record' ||
    surface.lifecycle === 'retired' ||
    surface.surfaceRole !== (mode === 'detail' ? 'record' : 'form')
  )
    return null;
  const query = def.queries.find((q) => q.queryId === ref(surface.dataSource));
  const entity = ref(query?.sourceEntity);
  if (!entity || query?.queryType !== 'get') return null;
  if (!closed && !isCustomizableRecordType(entity)) return null;
  if (
    !closed &&
    def.relations?.some(
      (r) =>
        r.ownership === 'parentScopedChild' && ref(r.sourceEntity) === entity,
    )
  )
    return null;
  const slots = surface.slots as { slot: string; slotId: string }[];
  const slotId = slots.find((s) => s.slot === 'sections')?.slotId;
  if (!slotId) return null;
  const surfaceId = String(surface.surfaceId);
  const builtin = (key: string) => [surfaceId, mode, slotId, key].join('/');
  const editor = def.surfaces
    .map((s) => s.documentEditor as SurfaceDocumentEditor | undefined)
    .find((e) => e?.headerFormSurfaceId === surfaceId);
  const c = surface.composition as SurfaceComposition | undefined;
  const form = surface.form as SurfaceForm | undefined;
  const selections = [
    ...(query.selections as {
      field: { targetId: string };
      orderKey: number;
    }[]),
  ].sort(byOrder);
  const definitions = new Map(def.fields.map((f) => [String(f.fieldId), f]));
  const operations =
    mode === 'detail'
      ? []
      : (def.operations ?? []).filter(
          (o) =>
            o.lifecycle !== 'retired' &&
            (o.effect as Row)?.kind ===
              (mode === 'create'
                ? 'createRecordEffect'
                : 'updateRecordEffect') &&
            ref((o.effect as Row).entity) === entity,
        );
  if (mode !== 'detail' && operations.length !== 1) return null;
  const members: Field[] = [];
  const sections: LayoutBody['sections'] = [
    {
      id: builtin('details'),
      label: layoutText(
        mode === 'detail' ? 'Details' : (editor?.headerLabel ?? 'Details'),
      ),
      fields: members,
    },
  ];
  const blocks: LayoutBody['blocks'] = [];
  function add(
    fieldId: string,
    binding: string,
    bindingType: string,
    label: string,
    required: boolean,
    more: boolean,
    into = members,
    calculation?: CalculatedDisplayField,
  ) {
    const contract = {
      owner: entity,
      operation: operations[0]?.operationId ?? null,
      query: query!.queryId,
      mode,
      field: fieldId,
      binding,
      type: definitions.get(fieldId)?.fieldType ?? null,
      ...(calculation && { calculation }),
      reference: form?.references?.find((r) => r.field === fieldId) ?? null,
      editor:
        [
          ...(editor?.headerFields ?? []),
          ...(editor?.headerRelations ?? []),
        ].find((f) => f.fieldId === fieldId) ?? null,
      column:
        c?.fields.find((col) => col.columnId === binding)?.reference ?? null,
    };
    contracts?.set(fieldId, contract);
    into.push({
      id: fieldId,
      binding,
      bindingType,
      contractDigest: layoutDigest(contract),
      editorInput:
        !!editor &&
        [
          ...editor.headerFields,
          ...(mode === 'create' ? (editor.headerRelations ?? []) : []),
        ].some((f) => f.fieldId === fieldId),
      label: layoutText(label),
      required,
      tier:
        more && !required && !fieldId.endsWith(':field.item_base_unit')
          ? 'progressive'
          : 'always',
      visibility: 'shown',
    });
  }
  if (mode === 'detail' && c) {
    const header = c.presentation?.header;
    const fixed = new Set([
      header?.title,
      header?.status,
      ...(header?.subtitle ?? []),
      ...(header?.facts ?? []),
      ...(c.presentation?.print?.totals ?? []),
      // TOTALS-SHOWN-1: these stand under their dataset, in its block.
      ...c.children.flatMap((child) => child.totals ?? []),
    ]);
    const groups = new Map<string, Field[]>();
    for (const group of c.presentation?.blocks ?? []) {
      // Historical sales order releases predate section IDs. This permanent
      // platform key identifies their shipping-address group across relabels.
      if (!group.columns.some((id) => id.endsWith(':column.ship_to_name')))
        return null;
      const key = 'shipping-address';
      const fields: Field[] = [];
      sections.push({
        id: builtin('group/' + key),
        label: layoutText(group.label),
        fields,
      });
      for (const column of group.columns) groups.set(column, fields);
    }
    for (const col of [...c.fields].sort(byOrder)) {
      if (fixed.has(col.columnId)) continue;
      const field = definitions.get(col.field);
      add(
        col.field,
        col.columnId,
        'query:' +
          String((field?.fieldType as Row | undefined)?.kind ?? 'result'),
        col.label,
        field?.presence === 'required',
        !!header && members.length >= 8,
        groups.get(col.columnId),
      );
    }
    for (const calculation of def.calculatedDisplayFields ?? []) {
      if (
        calculation.entityId === entity &&
        calculation.displaySinks.some(
          (sink) => sink.kind === 'record' && sink.surfaceId === surfaceId,
        )
      ) {
        add(
          calculation.fieldId,
          calculation.fieldId,
          'query:calculatedDisplay',
          calculation.label,
          false,
          !!header && members.length >= 8,
          members,
          calculation,
        );
      }
    }
    if (c.presentation?.progression)
      blocks.push({
        id: builtin('progression'),
        slotId,
        kind: 'progression',
        label: layoutText('Progress and next step'),
      });
    const childSlot = slots.find((s) => s.slot === 'childTables');
    if (childSlot && c.children.some((d) => !d.presentation?.rail))
      blocks.push({
        id: builtin('children'),
        slotId: childSlot.slotId,
        kind: 'children',
        label: layoutText('Tables and totals'),
      });
  } else {
    const header = [
      ...(editor?.headerFields ?? []),
      ...(mode === 'create' ? (editor?.headerRelations ?? []) : []),
    ];
    const ordered = [
      ...new Set([
        ...header.map((f) => String(f.fieldId)),
        ...selections.map((s) => s.field.targetId),
      ]),
    ];
    for (const fieldId of ordered) {
      const f = definitions.get(fieldId);
      const ef = header.find((f) => f.fieldId === fieldId);
      const ff = form?.fields?.find((f) => f.fieldId === fieldId);
      if (
        mode !== 'detail' &&
        (!f ||
          f.lifecycle === 'retired' ||
          f.numbering ||
          fieldId.includes(':derived_state_field.') ||
          form?.omit?.some((id) => id === fieldId))
      )
        continue;
      // CHANGE-MUST: a new record is asked for it, an older one may lack it.
      const required =
        mode === 'create'
          ? mustBeGiven(f)
          : f?.presence === 'required' ||
            (mode === 'edit' &&
              (f as Asked | undefined)?.olderMayLack === 'whenEdited');
      add(
        fieldId,
        fieldId,
        String((f?.fieldType as Row | undefined)?.kind ?? 'queryValue'),
        ef?.label ?? ff?.label ?? String(f?.label ?? fieldId),
        required,
        ((ef && 'disclosure' in ef ? ef.disclosure : undefined) ??
          ff?.disclosure) === 'more',
      );
    }
    if (mode === 'create')
      for (const relation of def.relations ?? []) {
        if (
          ref(relation.sourceEntity) !== entity ||
          relation.lifecycle === 'retired'
        )
          continue;
        const relationId = String(relation.relationId);
        const ef = editor?.headerRelations?.find(
          (f) => f.fieldId === relationId,
        );
        add(
          relationId,
          relationId,
          'relation:' + String(ref(relation.targetEntity)),
          ef?.label ?? relationId.split('.').at(-1)!.replaceAll('_', ' '),
          mustBeGiven(relation),
          false,
        );
      }
  }
  const order = [...blocks.map((b) => b.id), ...sections.map((s) => s.id)];
  return {
    schemaVersion: 'v6',
    surfaceId,
    mode,
    slotId,
    sections,
    blocks,
    order,
  };
}
/** PARTS-1: an arrangement on a page that lost answers or boxes, or has them again:
 * each field keeps its place and its words, and says of the page what it is now. */
export function reboundLayout(
  body: LayoutBody,
  base: LayoutBody | null,
): LayoutBody {
  if (!base) return body;
  const now = new Map(
    base.sections.flatMap(({ fields }) =>
      fields.map((field) => [field.id, field] as const),
    ),
  );
  return {
    ...body,
    sections: body.sections.map((section) => ({
      ...section,
      fields: section.fields.map((field) => ({
        ...field,
        ...now.get(field.id),
        label: field.label,
      })),
    })),
  };
}
export function layoutProblem(
  layout: SurfaceLayout,
  base: LayoutBody | null,
  /** The fields of this page are not the company's to arrange. */
  closed = false,
): string | null {
  if (!base) return 'This surface and mode do not declare a compatible slot.';
  const { body } = layout;
  const placed = (sections: LayoutBody['sections']) =>
    canonicalize(sections.map((s) => [s.id, s.fields.map((f) => f.id)]));
  if (closed && placed(body.sections) !== placed(base.sections))
    return 'The fields of this page stay as they are; only what the system knows can be arranged on it.';
  if (layoutDigest(body) !== layout.resultLayoutDigest)
    return 'The effective layout digest differs.';
  if (
    body.slotId !== base.slotId ||
    canonicalize(body.blocks) !== canonicalize(base.blocks)
  )
    return 'The declared slot or protected block bindings differ.';
  if (body.mode === 'detail' && Object.hasOwn(body, 'fillFromFile'))
    return 'Only a form can be filled from a file.';
  if (body.mode === 'detail' && Object.hasOwn(body, 'sameName'))
    return 'Only a form asks whether a name is there already.';
  const waiting = showWhenProblem(body);
  if (waiting) return waiting;
  if (body.mode !== 'detail' && body.parts)
    return 'Only a record page shows what the system knows.';
  const ids = body.sections.map((s) => s.id);
  const baseIds = base.sections.map((s) => s.id);
  const order = [
    ...ids,
    ...body.blocks.map((b) => b.id),
    ...(body.parts
      ? [
          ...body.parts.map((part) => part.id),
          ...body.order.filter((id) => PAGE_MEMBER.test(id)),
        ]
      : []),
  ];
  if (
    new Set(order).size !== order.length ||
    baseIds.some((id) => !ids.includes(id)) ||
    ids.some(
      (id) =>
        !baseIds.includes(id) && !/^tenant-section\/[0-9a-f-]{36}$/u.test(id),
    ) ||
    canonicalize([...order].sort()) !== canonicalize([...body.order].sort())
  )
    return 'Every section, part and protected block needs one placement in the body.';
  const contracts = (b: LayoutBody) =>
    b.sections
      .flatMap((s) => s.fields)
      .map((f) => canonicalize({ ...f, label: null }))
      .sort();
  if (
    canonicalize(body.order.filter((id) => ids.includes(id))) !==
    canonicalize(ids)
  )
    return 'The section order differs from the visible order.';
  const fields = body.sections.flatMap((s) => s.fields.map((f) => f.id));
  if (new Set(fields).size !== fields.length)
    return 'Each stable field has one placement.';
  if (canonicalize(contracts(base)) !== canonicalize(contracts(body)))
    return 'Every bound field needs exactly one compatible placement.';
  return null;
}
