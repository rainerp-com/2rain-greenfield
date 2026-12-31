import { z } from 'zod';

import { baseLayout, type LayoutDefinition } from './layout.js';
import { active, rows, target, type Json } from './record-fact.js';

/**
 * NEW-BESIDE-1: the record types a person may add from the form that links to
 * them. What opens is the type's own form with fewer fields: the required ones
 * and those its company ticked here. The design says only which types, which
 * fields and, where the company kept it to some, at which links; every form
 * reads it. A design without it compiles to the bytes it had.
 */

/** A lower runtime refuses the key. Provisional; renumbered at integration. */
export const NEW_BESIDE_SURFACE_READER = 303;
export const MAX_NEW_BESIDE_TYPES = 128;
export const MAX_NEW_BESIDE_NAMES = 64;

export const newBesideSchemas = (id: z.ZodType<string>) => {
  const names = z
    .array(id)
    .max(MAX_NEW_BESIDE_NAMES)
    .refine((all) => new Set(all).size === all.length, 'Name each one once.');
  return {
    newBeside: z
      .array(
        z.strictObject({
          entityId: id,
          /** Asked beside the required ones. */
          asks: names,
          /** The links it is offered at; left out: every link to the type,
           * also one that is made later. */
          at: names.min(1).optional(),
        }),
      )
      .min(1)
      .max(MAX_NEW_BESIDE_TYPES)
      .refine(
        (all) => new Set(all.map((one) => one.entityId)).size === all.length,
        'newBeside: one entry per record type',
      )
      .optional(),
  };
};

export interface NewBeside {
  readonly entityId: string;
  readonly asks: readonly string[];
  readonly at?: readonly string[];
}
/** Of an authored definition, or of a pinned surface payload. */
export const newBesideOf = (def: unknown): readonly NewBeside[] =>
  rows(def, 'newBeside').map((row) => ({
    entityId: String(row.entityId),
    asks: (row.asks as readonly string[] | undefined) ?? [],
    ...(row.at !== undefined && { at: row.at as readonly string[] }),
  }));
export interface BoundNewBeside extends NewBeside {
  /** What the company calls the type. */
  readonly label: string;
}
export const bindNewBeside = (def: unknown): readonly BoundNewBeside[] => {
  const labels = new Map(
    rows(def, 'entities').map((one) => [
      String(one.entityId),
      String(one.label ?? ''),
    ]),
  );
  return newBesideOf(def).map((one) => ({
    ...one,
    label: labels.get(one.entityId) ?? '',
  }));
};
/** Of a pinned surface payload. */
export const pinnedNewBeside = (payload: unknown): readonly BoundNewBeside[] =>
  (payload as { readonly newBeside?: readonly BoundNewBeside[] } | null)
    ?.newBeside ?? [];
export const declaresNewBeside = (def: unknown): boolean =>
  newBesideOf(def).length > 0;

/** Whether a link offers it. A box that is no link of the design (a question
 * of a button) offers it only where the company set no limit. */
export const besideAt = ({ at }: NewBeside, linkId: string | null): boolean =>
  at === undefined || (linkId !== null && at.includes(linkId));

export interface BesideChoice {
  readonly id: string;
  readonly label: string;
}
export interface BesideField extends BesideChoice {
  readonly required: boolean;
}

/** What the form of a type asks when a record is made, in its own order and
 * words; null where people make no record of it on a form of its own. */
export function besideFields(
  def: unknown,
  entityId: string,
): readonly BesideField[] | null {
  const queries = new Map(
    rows(def, 'queries').map((query) => [String(query.queryId), query]),
  );
  for (const surface of rows(def, 'surfaces')) {
    if (surface.surfaceRole !== 'form' || !active(surface)) continue;
    const query = queries.get(target(surface.dataSource));
    if (target(query?.sourceEntity) !== entityId) continue;
    const base = baseLayout(def as LayoutDefinition, surface, 'create');
    if (!base) continue;
    const own = rows(surface, 'layouts').find(
      (layout) => (layout.body as Json | undefined)?.mode === 'create',
    )?.body as typeof base | undefined;
    return (own ?? base).sections.flatMap(({ fields }) =>
      fields.map(({ id, label, required }) => ({
        id,
        label: label.text,
        required,
      })),
    );
  }
  return null;
}

/** The link, or the field that keeps an ID, which a box of a button's form
 * fills; a box that fills neither (the unit of a booking) goes by itself. */
export function filledLink(
  action: {
    readonly steps?: readonly {
      readonly bindings?: readonly {
        readonly path: readonly string[];
        readonly value: { readonly source: string; readonly inputId?: string };
      }[];
    }[];
  },
  inputId: string,
): string {
  for (const { bindings = [] } of action.steps ?? [])
    for (const { path, value } of bindings)
      if (
        value.source === 'input' &&
        value.inputId === inputId &&
        path.length === 2 &&
        ['values', 'patch', 'relations'].includes(path[0]!)
      )
        return path[1]!;
  return inputId;
}

export interface BesideLink {
  readonly id: string;
  /** The type whose form it stands on. */
  readonly from: string;
  /** Where neither a field nor a link has its name. */
  readonly label?: string;
}
/** Every link that leads to a type and that a person fills in on a form: a
 * link of the design, and a field that keeps the ID of a record of it. */
export function besideLinks(
  def: unknown,
  entityId: string,
): readonly BesideLink[] {
  const typeOf = new Map(
    rows(def, 'entities')
      .filter((entity) => active(entity))
      .map((entity) => [String(entity.entityId), String(entity.label)]),
  );
  const listed = new Set(
    rows(def, 'queries')
      .filter((query) => target(query.sourceEntity) === entityId)
      .map((query) => String(query.queryId)),
  );
  const found = new Map<string, string>();
  for (const link of rows(def, 'relations'))
    if (
      active(link) &&
      link.ownership !== 'parentScopedChild' &&
      target(link.targetEntity) === entityId &&
      typeOf.has(target(link.sourceEntity))
    )
      found.set(String(link.relationId), target(link.sourceEntity));
  const ofField = new Map(
    rows(def, 'fields')
      .filter((field) => active(field))
      .map((field) => [String(field.fieldId), target(field.entity)]),
  );
  const keeps = (fieldId: unknown, queryId: unknown) => {
    const from = ofField.get(String(fieldId));
    if (from && typeOf.has(from) && listed.has(String(queryId)))
      found.set(String(fieldId), from);
  };
  for (const surface of rows(def, 'surfaces')) {
    if (!active(surface)) continue;
    for (const one of rows(surface.form, 'references'))
      keeps(one.field, target(one.query));
    for (const key of ['headerFields', 'lineFields'])
      for (const one of rows(surface.documentEditor, key))
        keeps(one.fieldId, (one.reference as Json | undefined)?.queryId);
  }
  const boxes: BesideLink[] = [];
  const typeOfQuery = new Map(
    rows(def, 'queries').map((query) => [
      String(query.queryId),
      target(query.sourceEntity),
    ]),
  );
  for (const surface of rows(def, 'surfaces')) {
    const from = typeOfQuery.get(target(surface.dataSource)) ?? '';
    if (!active(surface) || !typeOf.has(from)) continue;
    for (const action of rows(surface.composition, 'actions'))
      for (const input of rows(action, 'inputs')) {
        if (input.type !== 'reference' || !listed.has(target(input.query)))
          continue;
        const inputId = String(input.inputId);
        const id = filledLink(action, inputId);
        if (found.has(id) || boxes.some((one) => one.id === id)) continue;
        boxes.push({
          id,
          from,
          label: `${String(input.label)} (${String(action.label)})`,
        });
      }
  }
  return [...[...found].map(([id, from]) => ({ id, from })), ...boxes];
}
