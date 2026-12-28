import { z } from 'zod';
import { standardCostFieldIds } from './item-costs.js';
import { recordReadQuery } from './record-read-query.js';
import { fieldLabels, hiddenWith, markedUpPrices } from './role-reads.js';

/**
 * OUTSIDE-1: what of a record type somebody outside the company may be shown:
 * everybody, or the customer it belongs to. One optional v6 key,
 * `outsideViews`. It is a CHOICE and no grant: with it nothing is open, nobody
 * is given a right and no record is read. What later opens a site reads this
 * and nothing wider (docs/design-notes/OUTSIDE-1.md).
 *
 * All of it is chosen one by one. A field or a stage that is added later is
 * not shown until somebody chooses it, and what EVERYONE sees is always
 * narrowed to chosen records: by stages, by a yes on the record, or both.
 *
 * Nothing here knows whether a field a company made is a cost or a note. Only
 * what tells an item's standard cost is never offered; the approver reads the
 * name of every other field.
 */
export const OUTSIDE_VIEW_SURFACE_READER = 273;
export const MAX_OUTSIDE_PARTS = 16;
export const MAX_OUTSIDE_STAGES = 64;
export const MAX_OUTSIDE_VIEWS = 64;

/** What a view can show of a record. */
export const OUTSIDE_PARTS = ['field', 'picture'] as const;
export type OutsidePart = (typeof OUTSIDE_PARTS)[number];
export const OUTSIDE_AUDIENCES = ['everyone', 'customer'] as const;
export type OutsideAudience = (typeof OUTSIDE_AUDIENCES)[number];

const once = (all: readonly string[]) => new Set(all).size === all.length;

export const outsideViewSchemas = (id: z.ZodType<string>) => ({
  outsideViews: z
    .array(
      z.strictObject({
        schemaVersion: z.literal('v6'),
        /** Its own, so a type may be shown in several ways: sold, and rented. */
        viewId: id,
        entityId: id,
        /** `customer`: only records whose link names who is signed in. */
        audience: z.discriminatedUnion('kind', [
          z.strictObject({ kind: z.literal('everyone') }),
          z.strictObject({ kind: z.literal('customer'), relationId: id }),
        ]),
        /** What an outsider reads over it. */
        title: z.string().trim().min(1).max(80),
        /** In the order they are shown. Tagged, so that lines and a figure of
         * an engine can stand beside them when they are built. `picture`: what
         * a files field for one file keeps, so that a company says which. */
        parts: z
          .array(z.strictObject({ kind: z.enum(OUTSIDE_PARTS), fieldId: id }))
          .min(1)
          .max(MAX_OUTSIDE_PARTS)
          .refine(
            (all) => once(all.map(({ fieldId }) => fieldId)),
            'A field is shown once',
          ),
        /** Only records in one of these. Said for every type with stages. */
        stateIds: z
          .array(id)
          .min(1)
          .max(MAX_OUTSIDE_STAGES)
          .refine(once, 'A stage is named once')
          .optional(),
        /** Only records that say yes here; empty counts as no. */
        only: z
          .strictObject({ kind: z.literal('yes'), fieldId: id })
          .optional(),
      }),
    )
    .min(1)
    .max(MAX_OUTSIDE_VIEWS)
    .refine(
      (all) => once(all.map(({ viewId }) => viewId)),
      'A view stands once',
    )
    .optional(),
});

export interface OutsideView {
  readonly schemaVersion: 'v6';
  readonly viewId: string;
  readonly entityId: string;
  readonly audience:
    | { readonly kind: 'everyone' }
    | { readonly kind: 'customer'; readonly relationId: string };
  readonly title: string;
  readonly parts: readonly {
    readonly kind: OutsidePart;
    readonly fieldId: string;
  }[];
  readonly stateIds?: readonly string[] | undefined;
  readonly only?:
    { readonly kind: 'yes'; readonly fieldId: string } | undefined;
}

type Row = Readonly<Record<string, unknown>>;
const rows = (def: unknown, key: string): readonly Row[] => {
  const found = (def as Row | null | undefined)?.[key];
  return Array.isArray(found) ? (found as Row[]) : [];
};
const ref = (value: unknown) => String((value as Row | undefined)?.targetId);
const active = (row: Row) => row.lifecycle !== 'retired';

export const outsideViewsOf = (def: unknown) =>
  rows(def, 'outsideViews') as unknown as readonly OutsideView[];
export const declaresOutsideViews = (def: unknown): boolean =>
  outsideViewsOf(def).length > 0;

export interface OutsideChoice {
  readonly id: string;
  readonly label: string;
}
/** One record type, and all that may be chosen of it. */
export interface OutsideType {
  readonly entityId: string;
  readonly label: string;
  readonly fields: readonly OutsideChoice[];
  /** Its files fields that keep one file, and take a picture. */
  readonly pictures: readonly OutsideChoice[];
  /** Links of the type to one other record: whose it is. */
  readonly owners: readonly (OutsideChoice & { readonly typeId: string })[];
  /** Its yes-or-no fields: which records are shown at all. */
  readonly yes: readonly OutsideChoice[];
  readonly stages: readonly OutsideChoice[];
}

/** Values worked out on the record itself, which its own read gives. */
const WORKED_OUT = [
  'calculatedDisplayFields',
  'derivedDecimals',
  'derivedTotals',
  'rollups',
] as const;

/**
 * What an item costs to buy, and every value that tells it. A price made of a
 * cost and a mark-up is what a customer pays, so it may be shown; the mark-up
 * beside it may not, for the two together tell the cost.
 */
function costsAndWhatTellsThem(def: unknown): ReadonlySet<string> {
  const types = rows(def, 'entities').map(({ entityId }) => String(entityId));
  const made = types.flatMap((entityId) => markedUpPrices(def, entityId));
  const prices = made.map(({ fieldId }) => String(fieldId));
  const told = new Set(
    hiddenWith(def, types.flatMap(standardCostFieldIds), prices),
  );
  for (const { bands } of made)
    if (bands) {
      told.add(bands.upToFieldId);
      told.add(bands.percentFieldId);
    }
  return told;
}

/** The files fields of a type for one picture. Of a field that keeps several
 * nobody has said which is meant for outsiders, so it is not offered. */
function pictureFields(def: unknown, entityId: string): OutsideChoice[] {
  const pictures = new Set(
    rows(def, 'documentCategories')
      .filter((c) =>
        ((c.contentTypes ?? []) as readonly string[]).some((type) =>
          type.startsWith('image/'),
        ),
      )
      .map((c) => String(c.categoryId)),
  );
  return rows(def, 'documentFields')
    .filter(
      (f) =>
        f.type === 'files' &&
        f.maxCount === 1 &&
        f.entityId === entityId &&
        // Without kinds of its own it takes pictures and PDF.
        ((ids) => ids.length === 0 || ids.some((id) => pictures.has(id)))(
          (f.allowedCategoryIds ?? []) as readonly string[],
        ),
    )
    .map((f) => ({ id: String(f.fieldId), label: String(f.label) }));
}

/** Every record type that can be shown outside, and what may be chosen of it. */
export function outsideTypes(def: unknown): readonly OutsideType[] {
  const kept = costsAndWhatTellsThem(def);
  const names = fieldLabels(def);
  const relations = rows(def, 'relations').filter(active);
  const lines = new Set(
    relations
      .filter((r) => r.ownership === 'parentScopedChild')
      .map((r) => ref(r.sourceEntity)),
  );
  const types = new Map(
    rows(def, 'entities')
      .filter(active)
      .map((e) => [String(e.entityId), String(e.label)]),
  );
  return [...types].flatMap(([entityId, label]) => {
    // Lines are shown with their record, and what has no read of its own never.
    const get = recordReadQuery(def as object, entityId) as Row | undefined;
    const machines = rows(def, 'stateMachines').filter(
      (m) => active(m) && ref(m.entity) === entityId,
    );
    // With two sets of stages, one list could not say which it means.
    if (lines.has(entityId) || !get || machines.length > 1) return [];
    const read = new Set(
      rows(get, 'selections').map((s) => String(s.fieldId ?? ref(s.field))),
    );
    const files = new Set(
      rows(def, 'documentFields').map((f) => String(f.fieldId)),
    );
    const fields = [
      ...rows(def, 'fields'),
      ...WORKED_OUT.flatMap((section) => rows(def, section)),
    ]
      .filter(
        (f) =>
          active(f) &&
          (f.entity ? ref(f.entity) : String(f.entityId)) === entityId,
      )
      .map((f) => String(f.fieldId))
      .filter(
        (id, at, all) =>
          read.has(id) &&
          !kept.has(id) &&
          !files.has(id) &&
          all.indexOf(id) === at,
      )
      .map((id) => ({ id, label: names.get(id) ?? id }));
    if (fields.length === 0) return [];
    return [
      {
        entityId,
        label,
        fields,
        pictures: pictureFields(def, entityId),
        owners: relations
          .filter(
            (r) =>
              r.ownership === 'reference' &&
              r.cardinality === 'manyToOne' &&
              ref(r.sourceEntity) === entityId &&
              types.has(ref(r.targetEntity)),
          )
          .map((r) => ({
            id: String(r.relationId),
            label: String(r.label ?? types.get(ref(r.targetEntity))),
            typeId: ref(r.targetEntity),
          })),
        yes: rows(def, 'fields')
          .filter(
            (f) =>
              active(f) &&
              ref(f.entity) === entityId &&
              (f.fieldType as Row | undefined)?.kind === 'booleanFieldType' &&
              read.has(String(f.fieldId)),
          )
          .map((f) => ({ id: String(f.fieldId), label: String(f.label) })),
        stages: machines.flatMap((machine) =>
          rows(machine, 'states')
            .filter(active)
            .map((s) => ({
              id: String(s.stateId),
              label: String(s.label ?? s.stateId),
            })),
        ),
      },
    ];
  });
}

export interface OutsideViewProblem {
  readonly subject: string;
  /** For the owner: what does not fit, and what to do. */
  readonly rule: string;
}

/** What is wrong with a view in this design, or null. The form, the assistant,
 * the compiler and a change that comes after it all ask here. */
export function outsideViewProblem(def: unknown): OutsideViewProblem | null {
  const views = outsideViewsOf(def);
  if (views.length === 0) return null;
  const types = new Map(outsideTypes(def).map((t) => [t.entityId, t]));
  const names = fieldLabels(def);
  const entities = new Map(
    rows(def, 'entities').map((e) => [String(e.entityId), String(e.label)]),
  );
  let customer: { readonly typeId: string; readonly label: string } | undefined;
  for (const one of views) {
    const label = entities.get(one.entityId) ?? one.entityId;
    const type = types.get(one.entityId);
    const said = `“${one.title}” under “Show outside”`;
    if (!type)
      return {
        subject: one.entityId,
        rule: `${said} shows “${label}”, which cannot be shown any more: it is gone, or is only a line of another record. Take that view off first.`,
      };
    const lost = one.parts.find(
      ({ kind, fieldId }) =>
        !type[kind === 'picture' ? 'pictures' : 'fields'].some(
          (f) => f.id === fieldId,
        ),
    )?.fieldId;
    if (lost !== undefined)
      return {
        subject: lost,
        rule: `${said} shows “${names.get(lost) ?? lost}” of “${label}”. That is a file and no field for one picture, tells what an item costs, or is not on the record any more. Take it off there first.`,
      };
    if (!one.parts.some(({ kind }) => kind === 'field'))
      return {
        subject: one.entityId,
        rule: `${said} shows only pictures. Choose a field too, so that people read what “${label}” they look at.`,
      };
    const { audience } = one;
    if (audience.kind === 'customer') {
      const owner = type.owners.find((o) => o.id === audience.relationId);
      if (!owner)
        return {
          subject: audience.relationId,
          rule: `${said} is for the customer “${label}” belongs to, and the link that says whose it is would not be there. Choose another link, or take that view off first.`,
        };
      // One person signs in for one record: it cannot be a person here and a
      // machine there.
      customer ??= { typeId: owner.typeId, label: one.title };
      if (customer.typeId !== owner.typeId)
        return {
          subject: audience.relationId,
          rule: `${said} belongs to a “${entities.get(owner.typeId) ?? owner.typeId}”, and “${customer.label}” to a “${entities.get(customer.typeId) ?? customer.typeId}”. The customer who signs in is one kind of record. Choose the same for all.`,
        };
    }
    if (type.stages.length > 0 && !one.stateIds)
      return {
        subject: one.entityId,
        rule: `“${label}” has stages. Choose in which of them ${said} shows it.`,
      };
    const stage = one.stateIds?.find(
      (id) => !type.stages.some((s) => s.id === id),
    );
    if (stage !== undefined)
      return {
        subject: stage,
        rule: `${said} shows “${label}” in a stage that would not be there. Take that stage off there first.`,
      };
    const yes = one.only?.fieldId;
    if (yes !== undefined && !type.yes.some((f) => f.id === yes))
      return {
        subject: yes,
        rule: `${said} shows only records that say yes in “${names.get(yes) ?? yes}”, which would not be there. Choose another field, or take that view off first.`,
      };
    if (audience.kind === 'everyone' && !one.stateIds && !yes)
      return {
        subject: one.entityId,
        rule: `${said} would show every “${label}” there is, to everyone. Choose the yes-or-no field that says which ones; add one to “${label}” if there is none.`,
      };
  }
  return null;
}
