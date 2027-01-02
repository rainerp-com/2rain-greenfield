import {
  LayoutConditionSchema,
  reboundLayout,
  showWhenAnswers,
  type LayoutShowWhen,
} from '../../canonical-model/src/layout.js';
import type { EditLocation, ReplayConflict } from './upgrade-diagnostics.js';
import { randomUUID } from 'node:crypto';
import {
  pageLayout,
  canonicalize,
  LayoutModeSchema,
  SHOW_WHEN_KINDS,
  LayoutTextSchema,
  layoutDigest,
  defaultPartId,
  COMES_BACK,
  comesBack,
  defaultPartsFor,
  MAX_PAGE_MEMBERS,
  PAGE_MEMBER,
  pageOrder,
  RecordPartSchema,
  sourcesOf,
  layoutProblem,
  isCompanyEntity,
  type LayoutBody,
  type LayoutDefinition,
  type LayoutMode,
  type DefaultPart,
  type RecordPart,
  type SurfaceLayout,
  isSourceForm,
  type SourceFormKind,
} from '@north-star/canonical-model';
import { z } from 'zod';

import {
  bindCondition,
  conditionProblem,
  conditionReads,
  conditionWords,
  operandKey,
  type Condition,
  type ConditionValue,
} from '../../canonical-model/src/condition.js';
import { engineCatalogue } from '../../canonical-model/src/engine-sources.js';
import { relationLabels } from './relation-labels.js';
import {
  designInUse,
  hasPartsAway,
} from '../../canonical-model/src/parts-away.js';
import { pageEntries } from '../../canonical-model/src/page-entries.js';
import {
  rows,
  stateFieldIdOf,
  target,
} from '../../canonical-model/src/record-fact.js';
import { knownForPages, partValues } from './known-for-page.js';

const id = z.string().min(1).max(512);
const version = z.literal('v6');
const positionSchema = z.union([
  z.strictObject({ edge: z.enum(['first', 'last']) }),
  z.strictObject({ before: id }),
  z.strictObject({ after: id }),
]);
const expect = z.string().regex(/^[a-f0-9]{64}$/u);
export const LayoutEditSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('createSection'),
    schemaVersion: version,
    id: z.string().regex(/^tenant-section\/[0-9a-f-]{36}$/u),
    parent: id,
    label: LayoutTextSchema,
    position: positionSchema,
    expected: expect,
  }),
  z.strictObject({
    kind: z.literal('rename'),
    schemaVersion: version,
    id,
    parent: id,
    label: LayoutTextSchema,
    expected: expect,
  }),
  z.strictObject({
    kind: z.literal('move'),
    schemaVersion: version,
    id,
    parent: id,
    destination: id,
    position: positionSchema,
    expected: expect,
  }),
  // FILL-FROM-FILE-2: the form's own button; id and parent are the slot's.
  z.strictObject({
    kind: z.literal('fillFromFile'),
    schemaVersion: version,
    id,
    parent: id,
    shown: z.boolean(),
    expected: expect,
  }),
  // ROLE-SHARED-2: this form asks whether a record of that name is there
  // already; id and parent are the slot's.
  z.strictObject({
    kind: z.literal('sameName'),
    schemaVersion: version,
    id,
    parent: id,
    asked: z.boolean(),
    expected: expect,
  }),
  // SCREENS-UPGRADE-1: a field that shows only while a condition holds;
  // null: it always shows again. `on` and `values` are how it was first
  // written: a saved change that holds them is still read.
  z
    .strictObject({
      kind: z.literal('showWhen'),
      schemaVersion: version,
      id,
      parent: id,
      when: LayoutConditionSchema.nullable().optional(),
      on: id.nullable().optional(),
      values: z.array(z.string().min(1).max(512)).max(64).optional(),
      expected: expect,
    })
    .refine(
      (e) =>
        e.when === undefined
          ? e.on !== undefined && e.values !== undefined
          : e.on === undefined && e.values === undefined,
      'Say the condition once.',
    ),
  // RECORD-PARTS-1: from here on this record page shows the parts its company
  // placed and no default; id and parent are the slot's.
  z.strictObject({
    kind: z.literal('arrangeParts'),
    schemaVersion: version,
    id,
    parent: id,
    /** What the page drew by hand when this was drafted, in its order. */
    members: z.array(z.string().regex(PAGE_MEMBER)).max(MAX_PAGE_MEMBERS),
    expected: expect,
  }),
  // A new part at its position, or, for a part that stands on
  // the page already, all that is said of it anew, where it stands.
  z.strictObject({
    kind: z.literal('placePart'),
    schemaVersion: version,
    id,
    parent: id,
    part: RecordPartSchema,
    position: positionSchema.optional(),
    expected: expect,
  }),
  z.strictObject({
    kind: z.literal('removePart'),
    schemaVersion: version,
    id,
    parent: id,
    expected: expect,
  }),
]);
export const LayoutRevisionSchema = z.strictObject({
  kind: z.literal('addLayoutRevision'),
  schemaVersion: version,
  surface: id,
  mode: LayoutModeSchema,
  scope: z.strictObject({ kind: z.literal('tenant'), schemaVersion: version }),
  revisionId: z.uuid(),
  predecessor: z.uuid().nullable(),
  edits: z.array(LayoutEditSchema).min(1).max(64),
  resultLayoutDigest: expect,
});
type Edit = z.infer<typeof LayoutEditSchema>;
type WithoutExpectation<E> = E extends Edit ? Omit<E, 'expected'> : never;
export type LayoutIntent = WithoutExpectation<Edit>;
export type LayoutRevision = z.infer<typeof LayoutRevisionSchema>;
export interface LayoutTarget {
  label: string;
  predecessor: string | null;
  body: LayoutBody;
  /** The fields of the form another one may wait on, with their answers. */
  answers?: readonly LayoutAnswers[];
  /** RECORD-PARTS-1: what may stand on this page, for whoever authors it. */
  known?: KnownForPage;
  /** The fields are not the company's to arrange: only parts and their place. */
  closed?: true;
  /** The page has lists or actions, not fields alone. */
  composed?: boolean;
  /** ROLE-SHARED-2: a form of a type that is called by a name, saved as one
   * record: only such a one can ask whether the name is there already. */
  asksName?: true;
}
export interface LayoutAnswers {
  readonly field: string;
  readonly values: readonly {
    readonly value: string;
    readonly label: string;
  }[];
}
type Named = { readonly text?: string } | string | undefined;
const named = (value: Named) =>
  typeof value === 'string' ? value : value?.text;
function layoutAnswers(def: LayoutDefinition, body: LayoutBody) {
  const fields = body.sections.flatMap((s) => s.fields);
  if (body.mode === 'detail' || fields.some((f) => f.editorInput)) return [];
  return fields
    .filter((f) => SHOW_WHEN_KINDS.includes(f.bindingType))
    .map((f): LayoutAnswers => {
      const type = def.fields.find((field) => field.fieldId === f.id)
        ?.fieldType as
        | {
            readonly options?: readonly {
              readonly optionId: string;
              readonly label?: Named;
            }[];
          }
        | undefined;
      return {
        field: f.id,
        values: type?.options
          ? type.options.map((o) => ({
              value: o.optionId,
              label: named(o.label) ?? o.optionId,
            }))
          : [
              { value: 'true', label: 'Yes' },
              { value: 'false', label: 'No' },
            ],
      };
    });
}
/** What an edit asks to wait for, as it is written; null: it always shows. */
function waitRule(
  e: Extract<LayoutIntent, { kind: 'showWhen' }>,
): LayoutShowWhen | null {
  if (e.when !== undefined) return e.when && { field: e.id, when: e.when };
  return e.on ? { field: e.id, on: e.on, values: e.values ?? [] } : null;
}
/** A field that left the form takes with it what waited on it. */
function dropMissingShowWhen(body: LayoutBody) {
  const placed = new Set(
    body.sections.flatMap((s) => s.fields.map((f) => f.id)),
  );
  const kept = body.showWhen?.filter(
    (rule) =>
      placed.has(rule.field) && placed.has(showWhenAnswers(rule)?.on ?? ''),
  );
  if (kept?.length) body.showWhen = kept;
  else delete body.showWhen;
}
export interface KnownForPage {
  readonly sources: readonly {
    readonly sourceId: string;
    readonly label: string;
    readonly row: string;
    readonly columns: readonly {
      readonly columnId: string;
      readonly label: string;
      readonly total?: true;
    }[];
    readonly ways?: readonly {
      readonly wayId: string;
      readonly label: string;
    }[];
    /** Why it cannot be taken off, for a warning nothing else says. */
    readonly stays?: string;
    /** CHAT-BLOCK-1: the form its rows have, if any. */
    readonly form?: SourceFormKind;
    /** It is about whoever looks and no record, so it is shown by its form. */
    readonly formOnly?: true;
  }[];
  /** What the condition of a part can be asked of. */
  readonly values: readonly ConditionValue[];
}
export function currentLayout(
  def: LayoutDefinition,
  surface: Record<string, unknown>,
  mode: LayoutMode,
): LayoutTarget | null {
  const page = pageLayout(def, surface, mode);
  if (!page) return null;
  const current = (surface.layouts as SurfaceLayout[] | undefined)?.find(
    (l) => l.body.mode === mode,
  );
  const body = current?.body ?? page.body;
  const answers = layoutAnswers(def, body);
  return {
    label: String(surface.label),
    predecessor: current?.revisionId ?? null,
    body,
    ...(page.closed && { closed: true as const }),
    ...(mode !== 'detail' &&
      asksForItsName(def, surface) && { asksName: true as const }),
    ...(answers.length && { answers }),
  };
}
/** What the check goes by: a live record that is archived and edited by its own
 * operations and called by a code or a title; not a part of another record, not
 * a company, and not a form with lines, which is saved step by step. */
function asksForItsName(
  def: LayoutDefinition,
  surface: Record<string, unknown>,
): boolean {
  if (surface.documentEditor) return false;
  const of = (value: unknown) =>
    String((value as { targetId?: unknown } | undefined)?.targetId ?? '');
  const rows = (key: string) =>
    (
      ((def as unknown as Record<string, unknown>)[key] ?? []) as Record<
        string,
        unknown
      >[]
    ).filter(({ lifecycle }) => lifecycle !== 'retired');
  const queries = rows('queries');
  const source = of(surface.dataSource);
  const entityId = of(
    queries.find(({ queryId }) => queryId === source)?.sourceEntity,
  );
  const effects = rows('operations').flatMap(({ effect }) => {
    const { kind, entity } = (effect ?? {}) as Record<string, unknown>;
    return of(entity) === entityId ? [kind] : [];
  });
  return (
    !isCompanyEntity(entityId) &&
    effects.includes('archiveRecordEffect') &&
    effects.includes('updateRecordEffect') &&
    queries.some(
      (query) =>
        query.queryType === 'resolve' &&
        of(query.sourceEntity) === entityId &&
        ((query.resolveMatchKeys ?? []) as unknown[]).length > 0,
    ) &&
    !rows('relations').some(
      (link) =>
        link.ownership === 'parentScopedChild' &&
        of(link.sourceEntity) === entityId,
    )
  );
}
/** The document editor declares at least one header input. Ordinary forms bind their own fields. */
export function arrangeableLayoutFields(
  body: LayoutBody,
  section: LayoutBody['sections'][number],
) {
  const editor =
    body.mode !== 'detail' &&
    body.sections.some((s) => s.fields.some((f) => f.editorInput));
  const fields = editor
    ? section.fields.filter((f) => f.editorInput)
    : section.fields;
  return [
    ...fields.filter((f) => f.tier === 'always'),
    ...fields.filter((f) => f.tier === 'progressive'),
  ];
}

/** Extend each adopted layout from the newly declared field contract, preserving the owner's placements. */
export function placeAddedLayoutField(def: LayoutDefinition, fieldId: string) {
  for (const surface of def.surfaces) {
    for (const layout of (surface.layouts as SurfaceLayout[] | undefined) ??
      []) {
      const body = layout.body;
      const page = pageLayout(def, surface, body.mode);
      const base = page?.body;
      if (page?.closed) {
        body.sections = page.body.sections;
        layout.resultLayoutDigest = layoutDigest(body);
        continue;
      }
      const section = base?.sections.find((s) =>
        s.fields.some((f) => f.id === fieldId),
      );
      if (!section) continue;
      const index = section.fields.findIndex((f) => f.id === fieldId);
      const field = section.fields[index]!;
      const existing = body.sections
        .flatMap((s) => s.fields)
        .find((f) => f.id === fieldId);
      if (existing) {
        // Publishing screens for a historical query-only field binds its existing placement.
        Object.assign(existing, field, { label: existing.label });
      } else {
        placeAfterBasePredecessor(body, section.fields, index);
      }
      layout.resultLayoutDigest = layoutDigest(body);
    }
  }
}

/**
 * A change that rebuilds a surface's base (the record page of a type gains its
 * composition with its first link) keeps each adopted layout's sections and
 * labels: fields still in the base are rebound to the new contract, fields
 * the base no longer holds are dropped, and new base fields are placed after
 * their base predecessor.
 */
export function reseatAdoptedLayouts(
  def: LayoutDefinition,
  surface: Record<string, unknown>,
) {
  for (const layout of (surface.layouts as SurfaceLayout[] | undefined) ?? []) {
    const body = layout.body;
    const page = pageLayout(def, surface, body.mode);
    if (!page) continue;
    const base = page.body;
    if (page.closed) body.sections = base.sections;
    const wanted = new Set(
      base.sections.flatMap((s) => s.fields.map((f) => f.id)),
    );
    for (const section of body.sections)
      section.fields = section.fields.filter((f) => wanted.has(f.id));
    for (const section of base.sections) {
      for (const [index, field] of section.fields.entries()) {
        const existing = body.sections
          .flatMap((s) => s.fields)
          .find((f) => f.id === field.id);
        if (existing) Object.assign(existing, field, { label: existing.label });
        else placeAfterBasePredecessor(body, section.fields, index);
      }
    }
    dropMissingShowWhen(body);
    body.blocks = base.blocks;
    for (const block of base.blocks)
      if (!body.order.includes(block.id)) body.order.push(block.id);
    layout.resultLayoutDigest = layoutDigest(body);
  }
}

function placeAfterBasePredecessor(
  body: LayoutBody,
  baseFields: LayoutBody['sections'][number]['fields'],
  index: number,
) {
  const predecessor = baseFields[index - 1];
  const field = baseFields[index]!;
  const destination = body.sections.find((section) =>
    section.fields.some((f) => f.id === predecessor?.id),
  );
  if (destination) {
    const at = destination.fields.findIndex((f) => f.id === predecessor!.id);
    destination.fields.splice(at + 1, 0, field);
  } else body.sections[0]!.fields.push(field);
}

function locate(b: LayoutBody, id: string) {
  const section = b.sections.find((s) => s.id === id);
  const block = b.blocks.find((s) => s.id === id);
  const part = b.parts?.find((s) => s.id === id);
  // Without its label, which is ours to better: a stored change is checked
  // against nothing of today's code.
  const handMade = b.parts &&
    b.order.includes(id) &&
    PAGE_MEMBER.test(id) && { id, slotId: b.slotId };
  const member = section ?? block ?? part ?? (handMade || undefined);
  if (member) return { parent: b.slotId, siblings: b.order, item: member };
  for (const s of b.sections) {
    const field = s.fields.find((f) => f.id === id);
    if (field)
      return { parent: s.id, siblings: s.fields.map((f) => f.id), item: field };
  }
  return null;
}
function source(b: LayoutBody, id: string) {
  const at = locate(b, id);
  if (!at) return null;
  const index = at.siblings.indexOf(id);
  return {
    parent: at.parent,
    before: at.siblings[index - 1] ?? null,
    after: at.siblings[index + 1] ?? null,
    item: at.item,
  };
}
function expectation(b: LayoutBody, e: LayoutIntent) {
  const dest = e.kind === 'move' ? e.destination : e.parent;
  const anchor =
    'position' in e && e.position && !('edge' in e.position)
      ? 'before' in e.position
        ? e.position.before
        : e.position.after
      : null;
  return layoutDigest({
    surface: b.surfaceId,
    mode: b.mode,
    slot: b.slotId,
    member: source(b, e.id),
    destination: dest === b.slotId ? b.order : source(b, dest),
    anchor: anchor ? source(b, anchor) : null,
    ...(e.kind === 'fillFromFile' && { shown: b.fillFromFile !== false }),
    ...(e.kind === 'sameName' && { asked: b.sameName === true }),
    ...(e.kind === 'showWhen' && {
      showWhen: b.showWhen?.find((rule) => rule.field === e.id) ?? null,
    }),
    ...(e.kind === 'arrangeParts' && { arranged: b.parts !== undefined }),
  });
}
function insertAt(ids: string[], p: z.infer<typeof positionSchema>) {
  if ('edge' in p) return p.edge === 'first' ? 0 : ids.length;
  const i = ids.indexOf('before' in p ? p.before : p.after);
  if (i < 0) throw new Error('The sibling anchor is outside the destination.');
  return i + Number('after' in p);
}
function applyEdit(b: LayoutBody, e: Edit, verifyDigest = true) {
  if (verifyDigest && expectation(b, e) !== e.expected)
    throw new Error(
      'The source binding, placement or previous value has changed.',
    );
  if (e.kind === 'fillFromFile') {
    if (b.mode === 'detail' || e.id !== b.slotId || e.parent !== b.slotId)
      throw new Error('Only a form can be filled from a file.');
    if ((b.fillFromFile !== false) === e.shown)
      throw new Error(
        `Fill from file is already ${e.shown ? 'shown' : 'hidden'} on this form.`,
      );
    if (e.shown) delete b.fillFromFile;
    else b.fillFromFile = false;
    return;
  }
  if (e.kind === 'sameName') {
    if (b.mode === 'detail' || e.id !== b.slotId || e.parent !== b.slotId)
      throw new Error('Only a form asks whether a name is there already.');
    if ((b.sameName === true) === e.asked)
      throw new Error(
        `Whether the name is there already is ${e.asked ? 'asked on this form already' : 'not asked on this form'}.`,
      );
    if (e.asked) b.sameName = true;
    else delete b.sameName;
    return;
  }
  if (e.kind === 'arrangeParts') {
    if (b.mode !== 'detail' || e.id !== b.slotId || e.parent !== b.slotId)
      throw new Error('Only a record page shows what the system knows.');
    if (b.parts)
      throw new Error('The parts of this page are arranged already.');
    b.parts = [];
    // What the page still draws by hand gets a place among its members.
    b.order.push(...e.members);
    return;
  }
  const at = locate(b, e.id);
  if (e.kind === 'showWhen') {
    if (!at || at.parent !== e.parent || !('binding' in at.item))
      throw new Error('Choose a field of this form.');
    const others = (b.showWhen ?? []).filter((rule) => rule.field !== e.id);
    const rule = waitRule(e);
    if (!rule && others.length === (b.showWhen?.length ?? 0))
      throw new Error(`${at.item.label.text} always shows already.`);
    if (rule && 'values' in rule && !rule.values.length)
      throw new Error('Choose at least one answer.');
    const next = [...others, ...(rule ? [rule] : [])].sort((x, y) =>
      x.field.localeCompare(y.field, 'en'),
    );
    if (next.length) b.showWhen = next;
    else delete b.showWhen;
    return;
  }
  if (e.kind === 'placePart' || e.kind === 'removePart') {
    const { parts } = b;
    if (!parts) throw new Error('No part of this page is arranged yet.');
    const k = parts.findIndex((part) => part.id === e.id);
    if (e.parent !== b.slotId || (at && k < 0))
      throw new Error('A part stands in the body of the page.');
    if (e.kind === 'removePart') {
      if (k < 0) throw new Error('This part is no longer on the page.');
      b.order.splice(b.order.indexOf(e.id), 1);
      b.parts = parts.toSpliced(k, 1);
    } else {
      if (e.part.id !== e.id) throw new Error('The part has another ID.');
      if (k < 0)
        b.order.splice(
          insertAt(b.order, e.position ?? { edge: 'last' }),
          0,
          e.id,
        );
      // Its own copy: a later edit of this list never changes this one.
      const part = structuredClone(e.part);
      b.parts = k < 0 ? [...parts, part] : parts.toSpliced(k, 1, part);
    }
  } else if (e.kind === 'createSection') {
    if (at || e.parent !== b.slotId)
      throw new Error('Choose a new section ID in the declared slot.');
    b.order.splice(insertAt(b.order, e.position), 0, e.id);
    b.sections.push({ id: e.id, label: e.label, fields: [] });
  } else {
    if (!at || at.parent !== e.parent)
      throw new Error('The member has moved or retired.');
    if (e.kind === 'rename') {
      if ('slotId' in at.item)
        throw new Error('Protected blocks keep their declared labels.');
      at.item.label = e.label;
    } else if ('binding' in at.item) {
      const from = b.sections.find((s) => s.id === e.parent)!;
      const to = b.sections.find((s) => s.id === e.destination);
      if (!to) throw new Error('A field needs a destination section.');
      from.fields.splice(
        from.fields.findIndex((f) => f.id === e.id),
        1,
      );
      to.fields.splice(
        insertAt(
          to.fields.map((f) => f.id),
          e.position,
        ),
        0,
        at.item,
      );
    } else {
      if (e.destination !== b.slotId)
        throw new Error('A section or protected block must stay in the body.');
      b.order.splice(b.order.indexOf(e.id), 1);
      b.order.splice(insertAt(b.order, e.position), 0, e.id);
    }
  }
  b.sections.sort((a, c) => b.order.indexOf(a.id) - b.order.indexOf(c.id));
}
export type LayoutReplayFinding = ReplayConflict & { editIndex: number };
export interface LayoutReplay {
  source: LayoutBody;
  sourceContracts: Map<string, Record<string, unknown>>;
  findings: LayoutReplayFinding[];
  externalFailures?: ReadonlyMap<string, EditLocation>;
  /** UPGRADE-REPAIR-1: the edits that were answered with "leave it out". */
  leftOut?: ReadonlySet<number>;
  blocked: { editIndex: number; blockedBy: number | EditLocation }[];
}

/** Historical field types keep their option IDs and order. New options and
 * current display labels do not invalidate a binding to that field. */
export function compatibleFieldType(before: unknown, after: unknown) {
  const old = before as {
    kind?: string;
    options?: Record<string, unknown>[];
  } | null;
  const next = after as typeof old;
  if (
    old?.kind === 'enumFieldType' &&
    next?.kind === old.kind &&
    old.options &&
    next.options
  ) {
    const ids = new Set(old.options.map((entry) => entry.optionId));
    const withoutLabel = (option: Record<string, unknown>) => ({
      ...option,
      label: null,
    });
    return (
      canonicalize({ ...old, options: old.options.map(withoutLabel) }) ===
      canonicalize({
        ...next,
        options: next.options
          .filter((entry) => ids.has(entry.optionId))
          .map(withoutLabel),
      })
    );
  }
  return canonicalize(before ?? null) === canonicalize(after ?? null);
}

// Only these binding-contract paths contain display labels. Future bindings,
// including a property named "label", participate in replay by default.
const displayLabelPaths = new Set([
  'calculation.label',
  'editor.label',
  'editor.presentation.options[].label',
  'editor.reference.details.values[].label',
  'editor.reference.create.label',
  'editor.reference.create.fields[].label',
  'editor.reference.create.fields[].presentation.options[].label',
]);

function withoutDisplayLabels(value: unknown, path = ''): unknown {
  if (Array.isArray(value))
    return value.map((entry) => withoutDisplayLabels(entry, path + '[]'));
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, child]) => {
      const childPath = path ? path + '.' + key : key;
      return displayLabelPaths.has(childPath)
        ? []
        : [[key, withoutDisplayLabels(child, childPath)]];
    }),
  );
}

function compatibleBinding(
  old: Record<string, unknown> | undefined,
  next: Record<string, unknown> | undefined,
) {
  if (!old || !next || !compatibleFieldType(old.type, next.type)) return false;
  return (
    canonicalize(withoutDisplayLabels({ ...old, type: null })) ===
    canonicalize(withoutDisplayLabels({ ...next, type: null }))
  );
}

function structuralConflict(
  sourceBody: LayoutBody,
  body: LayoutBody,
  edit: Edit,
  sourceContracts: LayoutReplay['sourceContracts'],
  contracts: LayoutReplay['sourceContracts'],
): ReplayConflict | undefined {
  const destination = edit.kind === 'move' ? edit.destination : edit.parent;
  const anchor =
    'position' in edit && edit.position && !('edge' in edit.position)
      ? 'before' in edit.position
        ? edit.position.before
        : edit.position.after
      : undefined;
  const ids = new Set(
    [edit.id, destination, anchor].filter((id): id is string => !!id),
  );
  for (const id of ids) {
    if (id === body.slotId) continue;
    const before = locate(sourceBody, id);
    const after = locate(body, id);
    if (
      !before &&
      !after &&
      (edit.kind === 'createSection' || edit.kind === 'placePart') &&
      id === edit.id
    )
      continue;
    const expected = before?.parent ?? null;
    const observed = after?.parent ?? null;
    if (!after)
      return { code: 'RETIRED_TARGET', subject: id, expected, observed };
    if (!before || observed !== expected)
      return { code: 'MOVED_MEMBER', subject: id, expected, observed };
    if ('binding' in before.item) {
      const old = before.item;
      const next = after.item;
      if (
        !('binding' in next) ||
        !compatibleBinding(sourceContracts.get(id), contracts.get(id)) ||
        old.bindingType !== next.bindingType ||
        old.required !== next.required ||
        old.editorInput !== next.editorInput ||
        (body.mode !== 'detail' && old.tier !== next.tier)
      )
        return {
          code: 'INCOMPATIBLE_TYPE',
          subject: id,
          expected: old,
          observed: next,
        };
    }
    if (edit.kind !== 'move' || (id !== edit.id && id !== anchor)) continue;
    // Ignore additions and removals elsewhere. A touched member crossing an existing
    // sibling has moved even if its parent ID still matches.
    const peers = before.siblings.filter((peer) =>
      after.siblings.includes(peer),
    );
    const actual = after.siblings.filter((peer) => peers.includes(peer));
    if (
      peers
        .slice(0, peers.indexOf(id))
        .some((peer) => actual.indexOf(peer) > actual.indexOf(id)) ||
      peers
        .slice(peers.indexOf(id) + 1)
        .some((peer) => actual.indexOf(peer) < actual.indexOf(id))
    )
      return {
        code: 'MOVED_MEMBER',
        subject: id,
        expected: peers,
        observed: actual,
      };
  }
  return;
}

export function historicalLayout(
  whole: LayoutDefinition | undefined,
  patch: LayoutRevision,
): LayoutReplay | undefined {
  // PARTS-1: whoever arranged it saw no box that was away.
  const parent = designInUse(whole);
  const surface = parent?.surfaces.find((s) => s.surfaceId === patch.surface);
  if (!parent || !surface) return;
  const sourceContracts: LayoutReplay['sourceContracts'] = new Map();
  const base = pageLayout(parent, surface, patch.mode, sourceContracts)?.body;
  if (!base) return;
  const saved = (surface.layouts as SurfaceLayout[] | undefined)?.find(
    (l) => l.body.mode === patch.mode,
  );
  return {
    source: saved?.body ?? base,
    sourceContracts,
    findings: [],
    blocked: [],
  };
}

export function draftLayoutRevision(
  target: LayoutTarget,
  intents: LayoutIntent[],
): LayoutRevision {
  const b = structuredClone(target.body);
  const edits = intents.map((intent) => {
    const edit = LayoutEditSchema.parse({
      ...intent,
      expected: expectation(b, intent),
    });
    applyEdit(b, edit);
    return edit;
  });
  return LayoutRevisionSchema.parse({
    kind: 'addLayoutRevision',
    schemaVersion: 'v6',
    surface: b.surfaceId,
    mode: b.mode,
    scope: { kind: 'tenant', schemaVersion: 'v6' },
    revisionId: randomUUID(),
    predecessor: target.predecessor,
    edits,
    resultLayoutDigest: layoutDigest(b),
  });
}
/**
 * PARTS-1: while a part is away a company arranges the form it sees, and each box
 * that is not there keeps its place: after the box it stood after, or before the
 * one it stood before, among those still in its section. So does what it waited for.
 */
function withHiddenPlaces(
  whole: LayoutBody,
  seen: LayoutBody,
  edits: readonly Edit[],
): LayoutBody {
  const body = structuredClone(seen);
  const there = new Set(
    seen.sections.flatMap((s) => s.fields.map((f) => f.id)),
  );
  for (const old of whole.sections) {
    const section = body.sections.find(({ id }) => id === old.id);
    if (!section) continue;
    for (const [index, field] of old.fields.entries()) {
      if (there.has(field.id)) continue;
      const at = (one: { readonly id: string }) =>
        section.fields.findIndex(({ id }) => id === one.id);
      const before = old.fields.slice(0, index).findLast((f) => at(f) >= 0);
      const after = old.fields.slice(index + 1).find((f) => at(f) >= 0);
      section.fields.splice(
        before ? at(before) + 1 : after ? at(after) : section.fields.length,
        0,
        structuredClone(field),
      );
    }
  }
  const asked = new Set(
    edits.flatMap((edit) => (edit.kind === 'showWhen' ? [edit.id] : [])),
  );
  const rules = [
    ...(whole.showWhen ?? []).filter(({ field }) => !asked.has(field)),
    ...(seen.showWhen ?? []).filter(({ field }) => asked.has(field)),
  ].sort((x, y) => x.field.localeCompare(y.field, 'en'));
  if (rules.length) body.showWhen = rules;
  else delete body.showWhen;
  return body;
}

export function applyLayoutRevision(
  def: LayoutDefinition,
  patch: LayoutRevision,
  replay?: LayoutReplay,
): string | null {
  if (!hasPartsAway(def)) return applyToSeen(def, patch, replay);
  const used = designInUse(def);
  const seen = {
    ...used,
    surfaces: used.surfaces.map((one) => ({ ...one })),
  } as LayoutDefinition;
  const at = (one: Record<string, unknown>) => one.surfaceId === patch.surface;
  const surface = def.surfaces.find(at);
  const whole = surface && currentLayout(def, surface, patch.mode);
  const problem = applyToSeen(seen, patch, replay);
  if (problem || !surface || !whole) return problem;
  const made = (seen.surfaces.find(at)!.layouts as SurfaceLayout[]).find(
    ({ body }) => body.mode === patch.mode,
  )!;
  const page = pageLayout(def, surface, patch.mode);
  const body = reboundLayout(
    withHiddenPlaces(whole.body, made.body, patch.edits),
    page?.body ?? null,
  );
  const layout = { ...made, body, resultLayoutDigest: layoutDigest(body) };
  const wrong = layoutProblem(layout, page?.body ?? null, page?.closed);
  if (wrong) return wrong;
  surface.layouts = [
    ...((surface.layouts as SurfaceLayout[] | undefined) ?? []).filter(
      (one) => one.body.mode !== patch.mode,
    ),
    layout,
  ].sort((a, b) => a.body.mode.localeCompare(b.body.mode, 'en'));
  return null;
}
function applyToSeen(
  def: LayoutDefinition,
  patch: LayoutRevision,
  replay?: LayoutReplay,
): string | null {
  const s = def.surfaces.find((v) => v.surfaceId === patch.surface);
  const target = s && currentLayout(def, s, patch.mode);
  if (!s || !target) {
    replay?.findings.push({
      code: 'RETIRED_TARGET',
      subject: patch.surface,
      expected: patch.mode,
      observed: null,
      editIndex: 0,
    });
    return 'This surface and mode cannot be arranged.';
  }
  if (
    target.predecessor !== patch.predecessor ||
    patch.predecessor === patch.revisionId
  )
    return 'The predecessor of this layout revision differs.';
  if (
    target.closed &&
    patch.edits.some(
      (edit) =>
        !['arrangeParts', 'placePart', 'removePart'].includes(edit.kind) &&
        target.body.sections.some(
          ({ id, fields }) =>
            id === edit.id || fields.some((one) => one.id === edit.id),
        ),
    )
  )
    return 'The fields of this page stay as they are; only what the system knows can be arranged on it.';
  const body = structuredClone(target.body);
  const original = replay && structuredClone(replay.source);
  const contracts: LayoutReplay['sourceContracts'] = new Map();
  const base = pageLayout(def, s, patch.mode, replay && contracts)!.body;
  const setAside = new Set<string>();
  if (original) {
    const known = new Set(
      original.sections.flatMap((section) => section.fields.map((f) => f.id)),
    );
    for (const section of body.sections) {
      for (const field of section.fields)
        if (!known.has(field.id)) setAside.add(field.id);
      section.fields = section.fields.filter((f) => !setAside.has(f.id));
    }
  }
  const failed = new Map<string, number | EditLocation>(
    replay?.externalFailures,
  );
  try {
    for (const [editIndex, edit] of patch.edits.entries()) {
      if (original && replay) {
        const refs = [edit.id, edit.parent];
        if (edit.kind === 'move') refs.push(edit.destination);
        if ('position' in edit && edit.position && !('edge' in edit.position))
          refs.push(
            'before' in edit.position
              ? edit.position.before
              : edit.position.after,
          );
        const blockedBy = refs
          .map((id) => failed.get(id))
          .find((index) => index !== undefined);
        const conflict = structuralConflict(
          original,
          body,
          edit,
          replay.sourceContracts,
          contracts,
        );
        applyEdit(original, edit, false);
        if (replay.leftOut?.has(editIndex)) {
          if (edit.kind === 'createSection' || edit.kind === 'placePart')
            failed.set(edit.id, editIndex);
          continue;
        }
        const waits = edit.kind === 'showWhen' ? waitRule(edit) : null;
        const asked = waits && showWhenAnswers(waits);
        if (asked && !conflict && !locate(body, asked.on)) {
          replay.findings.push({
            code: 'RETIRED_TARGET',
            subject: asked.on,
            expected: asked.values,
            observed: null,
            editIndex,
          });
          continue;
        }
        if (blockedBy !== undefined || conflict) {
          if (blockedBy !== undefined)
            replay.blocked.push({ editIndex, blockedBy });
          else replay.findings.push({ ...conflict!, editIndex });
          if (edit.kind !== 'rename' && edit.kind !== 'showWhen')
            failed.set(edit.id, blockedBy ?? editIndex);
          continue;
        }
      }
      const section = body.sections.find((s) => s.id === edit.parent);
      const field = section?.fields.find((f) => f.id === edit.id);
      if (!section || !field) {
        applyEdit(body, edit, !original);
        continue;
      }
      const visible = arrangeableLayoutFields(body, section);
      if (!visible.some((f) => f.id === field.id))
        return `${field.label.text} has no input in the document editor.`;
      const oldPosition = visible.findIndex((f) => f.id === field.id);
      const previousFields =
        replay && edit.kind === 'move' && edit.destination === section.id
          ? [...section.fields]
          : undefined;
      applyEdit(body, edit, !original);
      if (
        edit.kind === 'move' &&
        edit.destination === section.id &&
        arrangeableLayoutFields(body, section)[oldPosition]?.id === field.id
      ) {
        if (replay && previousFields) {
          section.fields = previousFields;
          replay.findings.push({
            code: 'MOVED_MEMBER',
            subject: edit.id,
            expected: edit.position,
            observed: { tier: field.tier, position: oldPosition },
            editIndex,
          });
          failed.set(edit.id, editIndex);
          continue;
        }
        return 'This move leaves the field in the same place. Reorder it within its up-front or More details group.';
      }
    }
  } catch (error) {
    return (error as Error).message;
  }
  if (replay && (replay.findings.length || replay.blocked.length))
    return 'The layout conflicts with the destination.';
  for (const section of base.sections) {
    for (const [index, field] of section.fields.entries())
      if (setAside.has(field.id))
        placeAfterBasePredecessor(body, section.fields, index);
  }
  const answers = layoutAnswers(def, body);
  for (const edit of patch.edits) {
    const rule =
      edit.kind === 'showWhen'
        ? body.showWhen?.find((one) => one.field === edit.id)
        : undefined;
    const asked = rule && showWhenAnswers(rule);
    if (!asked) continue;
    const known = answers.find((one) => one.field === asked.on)?.values;
    if (known && asked.values.some((v) => !known.some((k) => k.value === v)))
      return 'Choose a listed answer of that field.';
  }
  const layout = {
    body,
    ...(replay ? { placementRuleVersion: 1 as const } : {}),
    revisionId: patch.revisionId,
    resultLayoutDigest: replay ? layoutDigest(body) : patch.resultLayoutDigest,
  };
  const page = pageLayout(def, s, patch.mode);
  const problem = layoutProblem(layout, page?.body ?? null, page?.closed);
  if (problem) return problem;
  const existing = (s.layouts as SurfaceLayout[] | undefined) ?? [];
  s.layouts = [
    ...existing.filter((l) => l.body.mode !== patch.mode),
    layout,
  ].sort((a, b) => a.body.mode.localeCompare(b.body.mode, 'en'));
  return null;
}

/** RECORD-PARTS-1: a part as a person or the assistant says it. */
export interface PartAsked {
  readonly label?: string | undefined;
  readonly entries?: readonly RecordPart['entries'][number][] | undefined;
  /** Null: always. */
  readonly when?: Condition | null | undefined;
}
const FORM_WORDS: Readonly<Record<SourceFormKind, string>> = {
  talk: 'as a talk',
  standing: 'by where it stands',
  ticks: 'to tick off',
  tree: 'as a tree',
};
const PART_ACTIONS = ['addPart', 'changePart', 'removePart'];

/** What was asked, over what stands there, checked against what may stand on
 * this page. Only authoring asks the catalogue: a stored part whose source is
 * gone is idle and stops no later change. */
function placed(
  id: string,
  { known }: LayoutTarget,
  asked: PartAsked = {},
  standing?: RecordPart,
): { id: string; part: RecordPart } {
  const values = known?.values ?? [];
  const when =
    asked.when === undefined
      ? standing?.when
      : asked.when === null
        ? undefined
        : bindCondition(asked.when, values);
  const entries = asked.entries ?? standing?.entries ?? [];
  const sources = new Map(known?.sources.map((one) => [one.sourceId, one]));
  const stood = sourcesOf(standing ? [standing] : []);
  for (const { source, show, columns, ways = [] } of entries) {
    const found = sources.get(source);
    if (!found && stood.has(source)) continue;
    if (!found)
      throw new Error('Choose something the system knows of this record.');
    if (
      columns.some(
        ({ columnId }) =>
          !found.columns.some((column) => column.columnId === columnId),
      )
    )
      throw new Error(`Choose columns that ${found.label} has.`);
    if (
      ways.some(({ wayId }) => !found.ways?.some((one) => one.wayId === wayId))
    )
      throw new Error(`Choose ways on that ${found.label} has.`);
    if (isSourceForm(show) ? show !== found.form : found.formOnly === true)
      throw new Error(
        `“${found.label}” ${isSourceForm(show) ? `cannot be shown ${FORM_WORDS[show]}` : `is only shown ${FORM_WORDS[found.form!]}`}.`,
      );
  }
  const problem =
    asked.when &&
    conditionProblem(asked.when, values, {
      rowLabel: 'This record',
      ofCompany: true,
    });
  if (problem) throw new Error(problem);
  const text =
    asked.label?.trim() ||
    standing?.label.text ||
    sources.get(entries[0]?.source ?? '')?.label;
  // TOTALS-LINE-1: a total has no field of its own that names it on a page, so
  // its column keeps the name it was placed under.
  const named = entries.map((entry) => ({
    ...entry,
    columns: entry.columns.map((column) => {
      const total = sources
        .get(entry.source)
        ?.columns.find(
          (one) => one.columnId === column.columnId && 'total' in one,
        );
      return total && column.label === undefined
        ? { ...column, label: total.label }
        : column;
    }),
  }));
  const part = RecordPartSchema.safeParse({
    id,
    label: { schemaVersion: 'v6', text },
    entries: named,
    ...(when && { when }),
  });
  if (!part.success)
    throw new Error(
      'A part has a title and shows at least one column of something the system knows, at most twenty-four such things of sixteen columns.',
    );
  return { id, part: part.data };
}

/** RECORD-PARTS-1: a record page as it is shown, member by member. While its
 * company arranged no part, the defaults stand among its own members. */
export interface ShownPage {
  readonly order: readonly string[];
  /** The defaults that speak, by the ID they have until they are placed. */
  readonly defaults: ReadonlyMap<string, DefaultPart>;
}
export function shownPage(target: LayoutTarget): ShownPage {
  const { body, known, composed = false, predecessor } = target;
  if (body.mode !== 'detail' || !known || body.parts)
    return { order: body.order, defaults: new Map() };
  const declared = new Map(
    known.sources.map(({ sourceId, columns }) => [
      sourceId,
      new Set(columns.map(({ columnId }) => columnId)),
    ]),
  );
  // A default names a column that only some record types have (TIME-RULES-1):
  // a page is written with the ones its own type has.
  const defaults = defaultPartsFor({ composed }, new Set(declared.keys())).map(
    (one) => ({
      ...one,
      entries: one.entries.map((entry) => ({
        ...entry,
        columns: entry.columns.filter(({ columnId }) =>
          declared.get(entry.source)!.has(columnId),
        ),
      })),
    }),
  );
  const tables = body.blocks.find(({ kind }) => kind === 'children')?.id;
  // Before its first layout the tables of a page stand below all the rest.
  const own = predecessor
    ? body.order
    : body.order.filter((id) => id !== tables);
  const after =
    !predecessor && tables
      ? [
          tables,
          ...defaults
            .filter(({ stands }) => stands === 'afterTables')
            .map(defaultPartId),
        ]
      : [];
  return {
    order: [
      ...pageOrder<string>(
        own,
        tables,
        after.length
          ? defaults.filter(({ stands }) => stands !== 'afterTables')
          : defaults,
        { part: defaultPartId, handMade: (id) => id },
      ),
      ...after,
    ],
    defaults: new Map(defaults.map((one) => [defaultPartId(one), one])),
  };
}

/** The members that may stay where they are: the longest run of `now` that
 * stands in the order of `wanted`. */
function staying(now: readonly string[], wanted: readonly string[]) {
  const at = now.map((id) => wanted.indexOf(id));
  const best = at.map(() => ({ length: 1, from: -1 }));
  for (let k = 0; k < at.length; k += 1)
    for (let i = 0; i < k; i += 1)
      if (at[i]! < at[k]! && best[i]!.length >= best[k]!.length)
        best[k] = { length: best[i]!.length + 1, from: i };
  let k = best.reduce(
    (m, one, i) => (one.length > (best[m]?.length ?? 0) ? i : m),
    0,
  );
  const stay = new Set<string>();
  for (; k >= 0 && now[k] !== undefined; k = best[k]!.from) stay.add(now[k]!);
  return stay;
}

/**
 * The page as the person sees it. The first change of a part writes exactly
 * what the page showed, each default as an ordinary part where it stood; a
 * change of the fields alone leaves the defaults be.
 */
function withDefaultParts(
  target: LayoutTarget,
  { action, member = '' }: { action: string; member?: string | undefined },
) {
  const before = {
    intents: [] as LayoutIntent[],
    idOf: new Map<string, string>(),
  };
  const { body } = target;
  const { order, defaults } = shownPage(target);
  const ofParts =
    PART_ACTIONS.includes(action) ||
    member.startsWith('default/') ||
    PAGE_MEMBER.test(member);
  if (body.mode !== 'detail' || body.parts || !ofParts) return { body, before };
  const next = structuredClone(body);
  const add = (intent: LayoutIntent) => {
    before.intents.push(intent);
    applyEdit(next, { ...intent, expected: '' } as Edit, false);
  };
  const slot = { schemaVersion: 'v6', parent: body.slotId } as const;
  add({
    ...slot,
    kind: 'arrangeParts',
    id: body.slotId,
    members: order.filter((one) => PAGE_MEMBER.test(one)),
  });
  for (const shown of order) {
    const one = defaults.get(shown);
    if (!one) continue;
    const id = 'part/' + randomUUID();
    before.idOf.set(shown, id);
    add({
      ...slot,
      kind: 'placePart',
      id,
      position: { edge: 'last' },
      part: RecordPartSchema.parse({
        id,
        label: { schemaVersion: 'v6', text: one.title },
        entries: one.entries,
      }),
    });
  }
  const wanted = order.map((id) => before.idOf.get(id) ?? id);
  const stay = staying(next.order, wanted);
  for (const [k, id] of wanted.entries())
    if (!stay.has(id))
      add({
        ...slot,
        kind: 'move',
        id,
        destination: body.slotId,
        position: k ? { after: wanted[k - 1]! } : { edge: 'first' },
      });
  return { body: next, before };
}

/**
 * OPEN-MORE-1: whether a change of a record page only adds parts, of sources
 * that `mayAdd` takes, and leaves all that stands there. The first change of a
 * page writes down what it shows by itself: then exactly that, part for part
 * and place for place, before what is added. And no part is put under an ID
 * that the page or the change holds already: it would take the place of
 * another one. `definition` is the design the change is made on.
 */
export function onlyAddsParts(
  definition: unknown,
  change: LayoutRevision,
  mayAdd: (sourceId: string) => boolean,
): boolean {
  const surface = rows(definition, 'surfaces').find(
    ({ surfaceId }) => surfaceId === change.surface,
  );
  if (!surface) return false;
  const now = currentLayout(
    definition as LayoutDefinition,
    surface,
    change.mode,
  );
  if (!now || now.predecessor !== change.predecessor) return false;
  const written = withDefaultParts(
    {
      ...now,
      known: knownForPages(definition)(surface),
      composed: surface.composition !== undefined,
    },
    { action: 'addPart' },
  ).before.intents;
  const ids = change.edits.flatMap((edit) =>
    edit.kind === 'placePart' ? [edit.id] : [],
  );
  // Every draft gives what it writes down IDs of its own: they are read as the
  // ones of this writing down, by where they stand in the change.
  const own = new Map(
    written.flatMap((one, at) => {
      const edit = change.edits[at];
      return one.kind === 'placePart' && edit?.kind === 'placePart'
        ? [[edit.id, one.id] as const]
        : [];
    }),
  );
  const read = (value: unknown): unknown =>
    typeof value === 'string'
      ? (own.get(value) ?? value)
      : Array.isArray(value)
        ? value.map(read)
        : value && typeof value === 'object'
          ? Object.fromEntries(
              Object.entries(value).map(([key, held]) => [key, read(held)]),
            )
          : value;
  const added = change.edits.slice(written.length);
  return (
    added.length > 0 &&
    new Set(ids).size === ids.length &&
    !ids.some((one) => locate(now.body, one)) &&
    written.every((one, at) => {
      const { expected, ...edit } = change.edits[at]!;
      void expected;
      return canonicalize(read(edit)) === canonicalize(one);
    }) &&
    added.every(
      (edit) =>
        edit.kind === 'placePart' &&
        edit.part.entries.every(({ source }) => mayAdd(source)),
    )
  );
}

/** Both authoring channels resolve ids and anchor the edit to the layout they showed. */
export function layoutCommand(
  target: LayoutTarget,
  command: {
    action: string;
    member?: string | undefined;
    destination?: string | undefined;
    label?: string | undefined;
    /** showWhen: the condition it waits for; null: it always shows. */
    when?: Condition | null | undefined;
    part?: PartAsked | undefined;
  },
) {
  const { body: b, before } = withDefaultParts(target, command);
  const draft = (...intents: LayoutIntent[]) =>
    draftLayoutRevision(target, [...before.intents, ...intents]);
  const label = () =>
    LayoutTextSchema.parse({ schemaVersion: 'v6', text: command.label });
  if (command.action === 'create')
    return draftLayoutRevision(target, [
      {
        kind: 'createSection',
        schemaVersion: 'v6',
        id: 'tenant-section/' + randomUUID(),
        parent: b.slotId,
        position: { edge: 'last' },
        label: label(),
      },
    ]);
  if (command.action === 'showFill' || command.action === 'hideFill')
    return draftLayoutRevision(target, [
      {
        kind: 'fillFromFile',
        schemaVersion: 'v6',
        id: b.slotId,
        parent: b.slotId,
        shown: command.action === 'showFill',
      },
    ]);
  if (command.action === 'askSameName' && !target.asksName)
    throw new Error(
      b.mode === 'detail'
        ? 'Only a form asks whether a name is there already.'
        : 'This form saves no record that is called by a name of its own, so there is nothing to ask.',
    );
  if (command.action === 'askSameName' || command.action === 'skipSameName')
    return draftLayoutRevision(target, [
      {
        kind: 'sameName',
        schemaVersion: 'v6',
        id: b.slotId,
        parent: b.slotId,
        asked: command.action === 'askSameName',
      },
    ]);
  const member = before.idOf.get(command.member ?? '') ?? command.member ?? '';
  if (command.action === 'addPart')
    return draft({
      kind: 'placePart',
      schemaVersion: 'v6',
      parent: b.slotId,
      position: { edge: 'last' },
      ...placed('part/' + randomUUID(), target, command.part),
    });
  const standing = b.parts?.find((part) => part.id === member);
  if (command.action === 'changePart' || command.action === 'removePart') {
    if (!standing) throw new Error('Choose a part of this page.');
    const { entries = standing.entries, when } = command.part ?? {};
    const elsewhere = b.parts!.filter((one) => one !== standing && !one.when);
    const left = sourcesOf([
      ...elsewhere,
      ...(command.action === 'removePart' || when ? [] : [{ entries }]),
    ]);
    const stays = target.known?.sources.find(
      ({ sourceId, stays: why }) =>
        why &&
        !left.has(sourceId) &&
        standing.entries.some(({ source }) => source === sourceId),
    )?.stays;
    if (stays) throw new Error(stays);
    if (command.action === 'removePart' && comesBack(b, member))
      throw new Error(COMES_BACK);
    return draft(
      command.action === 'removePart'
        ? {
            kind: 'removePart',
            schemaVersion: 'v6',
            id: member,
            parent: b.slotId,
          }
        : {
            kind: 'placePart',
            schemaVersion: 'v6',
            parent: b.slotId,
            ...placed(member, target, command.part, standing),
          },
    );
  }
  const at = locate(b, member);
  if (!at)
    throw new Error('Choose a section, field, part or block from this page.');
  if (command.action === 'rename')
    return draft({
      kind: 'rename',
      schemaVersion: 'v6',
      id: member,
      parent: at.parent,
      label: label(),
    });
  if (command.action === 'showWhen')
    return draft({
      kind: 'showWhen',
      schemaVersion: 'v6',
      id: member,
      parent: at.parent,
      when: command.when ?? null,
    });
  let destination = at.parent;
  let position: z.infer<typeof positionSchema>;
  if (command.action === 'move') {
    if (!command.destination) throw new Error('Choose a destination section.');
    destination = command.destination;
    position = { edge: 'last' };
  } else {
    const section = b.sections.find((s) => s.id === at.parent);
    const item = at.item;
    const siblings =
      section && 'tier' in item
        ? arrangeableLayoutFields(b, section)
            .filter((f) => f.tier === item.tier)
            .map((f) => f.id)
        : at.siblings;
    const i = siblings.indexOf(member);
    if (command.action === 'up' && i > 0)
      position = { before: siblings[i - 1]! };
    else if (command.action === 'down' && i >= 0 && i < siblings.length - 1)
      position = { after: siblings[i + 1]! };
    else throw new Error('Choose a position inside this group.');
  }
  return draft({
    kind: 'move',
    schemaVersion: 'v6',
    id: member,
    parent: at.parent,
    destination,
    position,
  });
}

/** RECORD-PARTS-1: the parts of a page and what may be added, by ID, for the
 * assistant. */
export function knownPartLines(target: LayoutTarget): string[] {
  const { body, known } = target;
  if (!known) return [];
  const entries = (of: readonly RecordPart['entries'][number][]) =>
    of
      .map(
        ({ source, show, columns, ways }) =>
          `${source} as ${show}: ${columns.map(({ columnId, label }) => columnId + (label ? ` "${label}"` : '')).join(', ')}${ways ? `, ways ${ways.map(({ wayId, label }) => wayId + (label ? ` "${label}"` : '')).join(', ') || 'none'}` : ''}`,
      )
      .join(' | ');
  return [
    ...(body.parts ?? []).map(
      (part) =>
        `${part.id} part "${part.label.text}" [${entries(part.entries)}]`,
    ),
    ...[...shownPage(target).defaults].map(
      ([id, one]) => `${id} part "${one.title}" [${entries(one.entries)}]`,
    ),
    ...known.sources.map(
      (one) =>
        `may show ${one.sourceId}${one.form ? ` (${one.formOnly ? 'only' : 'also'} as ${one.form})` : ''} "${one.label}" [${one.columns.map((c) => `${c.columnId} ${c.label}`).join(', ')}]${one.ways ? ` ways [${one.ways.map((w) => `${w.wayId} ${w.label}`).join(', ')}]` : ''}`,
    ),
    // A field's kind is said with it; only a choice needs its answers.
    ...(known.values.length
      ? [
          `a part's condition may go by ${known.values
            .map(
              ({ operand, kind, options }) =>
                `${operandKey(operand)} (${kind}${options ? `: ${options.map(({ optionId, label }) => `${optionId} ${label}`).join(', ')}` : ''})`,
            )
            .join(', ')}`,
        ]
      : []),
  ];
}

/** A part in the words the person who approves it reads. */
export function partInWords(part: RecordPart, definition: unknown): string {
  const { sources, columns, ways, values } = catalogueWords(definition);
  const shown = part.entries.map((entry) => {
    const source = sources.get(entry.source);
    const named = entry.columns.map(
      ({ columnId, label }) =>
        label ?? columns.get(columnId) ?? 'a column no longer known',
    );
    return `${source ?? 'something no longer known'} as ${entry.show === 'sentence' ? 'a sentence' : entry.show === 'table' ? 'a table' : entry.show === 'figures' ? 'figures' : { talk: 'a talk', standing: 'a list of where each stands, with Stop', ticks: 'a list to tick off', tree: 'a tree to open and close' }[entry.show]}: ${named.join(', ')}${entry.ways ? `, ${entry.ways.length ? `with the links ${entry.ways.map(({ wayId, label }) => `“${label ?? ways.get(wayId) ?? 'a link no longer known'}”`).join(', ')}` : 'without its links'}` : ''}`;
  });
  return `${part.label.text} (what the system knows: ${shown.join('; ')}${part.when ? `; only while ${conditionWords(part.when.where, values(part))}` : ''})`;
}
const wordsByDefinition = new WeakMap<object, ReturnType<typeof readWords>>();
/** Asked once for each design that is described, not once for each part. */
function catalogueWords(definition: unknown) {
  const key = definition as object;
  const known = wordsByDefinition.get(key);
  if (known) return known;
  const read = readWords(definition);
  wordsByDefinition.set(key, read);
  return read;
}
function readWords(definition: unknown) {
  const catalogue = engineCatalogue(definition);
  const own = pageEntries(definition, catalogue, relationLabels(definition));
  const offered = rows(definition, 'entities').flatMap(({ entityId }) =>
    own(String(entityId)),
  );
  const typeOfField = new Map(
    rows(definition, 'fields').map((field) => [
      String(field.fieldId),
      target(field.entity),
    ]),
  );
  for (const machine of rows(definition, 'stateMachines'))
    typeOfField.set(stateFieldIdOf(machine), target(machine.entity));
  return {
    sources: new Map<string, string>([
      ...[...catalogue.sources.values()].map(
        ({ sourceId, label }) => [sourceId, label] as const,
      ),
      ...offered.map(({ sourceId, label }) => [sourceId, label] as const),
    ]),
    columns: new Map<string, string>(
      [...catalogue.sources.values(), ...offered].flatMap(({ columns }) =>
        columns.map(({ columnId, label }) => [columnId, label] as const),
      ),
    ),
    ways: new Map<string, string>(
      [...catalogue.sources.values()].flatMap(({ ways = [] }) =>
        ways.map(({ wayId, label }) => [wayId, label] as const),
      ),
    ),
    values: ({ when }: RecordPart) => {
      const [first] = when
        ? conditionReads(when.where).flatMap((one) =>
            one.kind === 'field' ? [one.fieldId] : [],
          )
        : [];
      return partValues(definition, typeOfField.get(first ?? '') ?? '');
    },
  };
}

/** UPGRADE-REPAIR-1: what one edit is about, by the words on the page. */
export function editInWords(edit: unknown, designs: readonly unknown[]) {
  const { kind, id, label } = edit as {
    readonly kind: Edit['kind'];
    readonly id: string;
    readonly label?: { readonly text: string };
  };
  const found = (value: unknown): string | undefined => {
    if (!value || typeof value !== 'object') return undefined;
    const one = value as {
      readonly id?: unknown;
      readonly fieldId?: unknown;
      readonly label?: string | { readonly text?: string };
    };
    if (one.id === id || one.fieldId === id) {
      const text = typeof one.label === 'string' ? one.label : one.label?.text;
      if (text) return text;
    }
    for (const child of Object.values(value)) {
      const text = found(child);
      if (text) return text;
    }
    return undefined;
  };
  const name =
    label?.text ??
    designs.reduce<string | undefined>(
      (text, one) => text ?? found(one),
      undefined,
    ) ??
    '';
  const of = name ? `“${name}”` : 'a part of it';
  switch (kind) {
    case 'createSection':
      return `the section ${of}`;
    case 'rename':
      return `the name ${of}`;
    case 'move':
      return `the place of ${of}`;
    case 'showWhen':
      return `when ${of} is shown`;
    default:
      return 'what stands on the page';
  }
}
