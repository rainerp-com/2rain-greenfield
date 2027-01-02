import { mustBeGiven } from './older-may-lack.js';
import { z } from 'zod';

import { active, rows, target, type Json } from './record-fact.js';
import { recordReadQuery } from './record-read-query.js';

/**
 * PARTNER-CODES-1: a company says of a record type of its own that its rows are
 * codes: one link names whose code it is, another what it stands for, a text
 * holds the code, and a second text, if any, the words that one uses for it.
 * The rows are ordinary records, under the rights of their type; the design
 * only says how they are read. One code of one record at the first link stands
 * for one record at the second. A type not named here compiles to the bytes it
 * had.
 */

/** A lower runtime would let one code stand for two records, without a word. */
export const PARTNER_CODE_OPERATION_READER = 293;
export const MAX_PARTNER_CODE_TYPES = 32;
/** The longest text that is looked up as a code. */
export const PARTNER_CODE_MAXIMUM_LENGTH = 120;

export const partnerCodeSchemas = (id: z.ZodType<string>) => ({
  partnerCodes: z
    .array(
      z.strictObject({
        /** The type whose rows are codes. */
        entityId: id,
        /** Its link to whose code it is. */
        partnerRelationId: id,
        /** Its link to what the code stands for. */
        thingRelationId: id,
        codeFieldId: id,
        /** What that one calls the thing. */
        wordsFieldId: id.optional(),
      }),
    )
    .min(1)
    .max(MAX_PARTNER_CODE_TYPES)
    .refine(
      (all) => new Set(all.map((one) => one.entityId)).size === all.length,
      'partnerCodes: one entry per record type',
    )
    .optional(),
});

export interface PartnerCodeType {
  readonly entityId: string;
  readonly partnerRelationId: string;
  readonly thingRelationId: string;
  readonly codeFieldId: string;
  readonly wordsFieldId?: string;
}
export const partnerCodesOf = (def: unknown): readonly PartnerCodeType[] =>
  rows(def, 'partnerCodes').map((row) => ({
    entityId: String(row.entityId),
    partnerRelationId: String(row.partnerRelationId),
    thingRelationId: String(row.thingRelationId),
    codeFieldId: String(row.codeFieldId),
    ...(typeof row.wordsFieldId === 'string' && {
      wordsFieldId: row.wordsFieldId,
    }),
  }));
export const declaresPartnerCodes = (def: unknown): boolean =>
  partnerCodesOf(def).length > 0;

/** Spaces and invisible signs, as a class of a pattern: written out, so that the
 * program and the database leave out the same ones. */
export const PARTNER_CODE_IGNORED =
  '\\u0001-\\u0020\\u007f-\\u00a0\\u00ad\\u1680\\u2000-\\u200f\\u2028-\\u202f\\u205f-\\u2064\\u3000\\ufeff';
const IGNORED = new RegExp(`[${PARTNER_CODE_IGNORED}]+`, 'gu');
/**
 * How two codes are compared: without capitals, spaces and invisible signs, as
 * every code that is scanned is. Every other sign counts: "HX-9" is not "HX9".
 */
export const partnerCodeKey = (code: string): string =>
  code.normalize('NFKC').replace(IGNORED, '').toLowerCase();

const typeOf = (def: unknown, entityId: string) =>
  rows(def, 'entities').find((one) => one.entityId === entityId && active(one));

/** The links a row of codes can be read by: always there, to a record of its
 * own and not the one it is a line of. */
export const partnerCodeLinks = (def: unknown, entityId: string) =>
  rows(def, 'relations').filter(
    (one) =>
      active(one) &&
      target(one.sourceEntity) === entityId &&
      one.required === true &&
      typeOf(def, target(one.targetEntity)) !== undefined &&
      nameListOf(def, target(one.targetEntity)) !== undefined,
  );

const textOf = (field: Json | undefined) =>
  field &&
  active(field) &&
  (field.fieldType as { kind?: unknown } | undefined)?.kind === 'textFieldType';
export const partnerCodeTexts = (def: unknown, entityId: string) => {
  const list = ownList(def, entityId);
  const read = new Set(
    rows(list, 'selections').map((one) => target(one.field)),
  );
  return rows(def, 'fields').filter(
    (one) =>
      target(one.entity) === entityId &&
      textOf(one) &&
      read.has(String(one.fieldId)),
  );
};

/** The type's own whole list, with what its records are called by. */
export function ownList(def: unknown, entityId: string): Json | undefined {
  const own = `${entityId.replace(':entity.', ':query.')}_list`;
  return rows(def, 'queries').find(
    (one) =>
      one.queryId === own &&
      active(one) &&
      one.queryType === 'list' &&
      one.tier === 'q0' &&
      !one.readModel,
  );
}
export function nameListOf(
  def: unknown,
  entityId: string,
): { readonly queryId: string; readonly fieldId: string } | undefined {
  const list = ownList(def, entityId);
  if (!list) return undefined;
  const read = new Set(
    rows(list, 'selections').map((one) => target(one.field)),
  );
  const keys = rows(def, 'queries')
    .filter(
      (one) =>
        active(one) &&
        one.queryType === 'resolve' &&
        target(one.sourceEntity) === entityId,
    )
    .flatMap((one) => rows(one, 'resolveMatchKeys'))
    .sort((a, b) => Number(a.orderKey) - Number(b.orderKey));
  const known = (authority: string) =>
    keys
      .filter((key) => key.authority === authority)
      .map((key) => target(key.field))
      .find((field) => read.has(field));
  const fieldId = known('advisory') ?? known('identifier');
  return fieldId ? { queryId: String(list.queryId), fieldId } : undefined;
}

/** The one plain way to add a row, by which a new code is remembered. */
const createOf = (def: unknown, entityId: string): Json | undefined => {
  const creates = rows(def, 'operations').filter(
    (one) =>
      active(one) &&
      (one.effect as Json | undefined)?.kind === 'createRecordEffect' &&
      target((one.effect as Json).entity) === entityId,
  );
  return creates.length === 1 ? creates[0] : undefined;
};

/** Why these rows cannot be codes in this way, as a sentence, or null. */
export function partnerCodeRefusal(
  def: unknown,
  type: PartnerCodeType,
): string | null {
  const { entityId, partnerRelationId, thingRelationId } = type;
  if (!typeOf(def, entityId)) return 'The record type is not in use.';
  if (!ownList(def, entityId) || !createOf(def, entityId))
    return 'Its records have no list of their own, or nobody can add one.';
  const links = new Set(
    partnerCodeLinks(def, entityId).map((one) => String(one.relationId)),
  );
  if (!links.has(partnerRelationId) || !links.has(thingRelationId))
    return 'Choose two links that every one of its records must have: whose code it is, and what it stands for.';
  if (partnerRelationId === thingRelationId)
    return 'Whose code it is and what it stands for are two links.';
  const texts = new Map(
    partnerCodeTexts(def, entityId).map((one) => [String(one.fieldId), one]),
  );
  const code = texts.get(type.codeFieldId);
  if (!code || code.presence !== 'required')
    return 'Choose a text for the code that every one of its records must have.';
  if (type.wordsFieldId !== undefined && !texts.has(type.wordsFieldId))
    return 'Choose a text of these records for the words.';
  if (type.wordsFieldId === type.codeFieldId)
    return 'The code and the words are two texts.';
  return null;
}

export function partnerCodeProblem(
  def: unknown,
): { readonly entityId: string; readonly message: string } | null {
  for (const type of partnerCodesOf(def)) {
    const message = partnerCodeRefusal(def, type);
    if (message) return { entityId: type.entityId, message };
  }
  return null;
}

export interface BoundPartnerCodes extends PartnerCodeType {
  /** The type's own list, with its own right: who may see codes. */
  readonly listQueryId: string;
  /** Its own create, with its own right: who may add one. */
  readonly createOperationId: string;
  /** The types at the two links, and the list and field each is named by. */
  readonly partner: BoundPartnerSide;
  readonly thing: BoundPartnerSide;
  /** Where records of any type name a partner: a link, or a field that holds
   * the ID of one. */
  readonly names: readonly {
    readonly entityId: string;
    readonly id: string;
    readonly kind: 'link' | 'field';
  }[];
  /** What else a new row must be given: then it is added on its own form. */
  readonly asksMore: boolean;
}
export interface BoundPartnerSide {
  readonly entityId: string;
  readonly queryId: string;
  readonly fieldId: string;
  /** The read of one record. */
  readonly readQueryId: string | null;
}

/** Every link to records of a type, and every field a page lets somebody choose
 * one of them for (the built-in documents hold the ID as a text). */
function namesOf(def: unknown, entityId: string): BoundPartnerCodes['names'] {
  const lists = new Set(
    rows(def, 'queries')
      .filter((one) => target(one.sourceEntity) === entityId)
      .map((one) => String(one.queryId)),
  );
  const ofField = new Map(
    rows(def, 'fields').map((one) => [String(one.fieldId), target(one.entity)]),
  );
  const fields = new Set<string>();
  for (const surface of rows(def, 'surfaces')) {
    if (!active(surface)) continue;
    for (const key of ['headerFields', 'lineFields'])
      for (const one of rows(surface.documentEditor, key))
        if (
          lists.has(String((one.reference as Json | undefined)?.queryId ?? ''))
        )
          fields.add(String(one.fieldId));
    for (const one of rows(surface.form, 'references'))
      if (lists.has(target(one.query)))
        fields.add(target(one.field) || String(one.field));
  }
  return [
    ...rows(def, 'relations')
      .filter((one) => active(one) && target(one.targetEntity) === entityId)
      .map((one) => ({
        entityId: target(one.sourceEntity),
        id: String(one.relationId),
        kind: 'link' as const,
      })),
    ...[...fields].flatMap((id) => {
      const of = ofField.get(id);
      return of ? [{ entityId: of, id, kind: 'field' as const }] : [];
    }),
  ].sort((a, b) => (a.id < b.id ? -1 : 1));
}

export const bindPartnerCodes = (def: unknown): readonly BoundPartnerCodes[] =>
  partnerCodesOf(def).map((type) => {
    const side = (relationId: string): BoundPartnerSide => {
      const link = rows(def, 'relations').find(
        (one) => one.relationId === relationId,
      );
      const entityId = target(link?.targetEntity);
      const read = recordReadQuery(
        { operations: rows(def, 'operations'), queries: rows(def, 'queries') },
        entityId,
      ) as Json | undefined;
      return {
        entityId,
        ...nameListOf(def, entityId)!,
        readQueryId: read ? String(read.queryId) : null,
      };
    };
    const known = new Set([type.codeFieldId, type.wordsFieldId]);
    const links = new Set([type.partnerRelationId, type.thingRelationId]);
    return {
      ...type,
      listQueryId: String(ownList(def, type.entityId)!.queryId),
      createOperationId: String(createOf(def, type.entityId)!.operationId),
      partner: side(type.partnerRelationId),
      thing: side(type.thingRelationId),
      names: namesOf(
        def,
        target(
          rows(def, 'relations').find(
            (one) => one.relationId === type.partnerRelationId,
          )?.targetEntity,
        ),
      ),
      asksMore:
        rows(def, 'fields').some(
          (one) =>
            active(one) &&
            target(one.entity) === type.entityId &&
            mustBeGiven(one) &&
            one.numbering === undefined &&
            one.defaultValue === undefined &&
            !known.has(String(one.fieldId)),
        ) ||
        rows(def, 'relations').some(
          (one) =>
            active(one) &&
            target(one.sourceEntity) === type.entityId &&
            mustBeGiven(one) &&
            !links.has(String(one.relationId)),
        ),
    };
  });

/** The types of a pinned surface payload whose rows are codes. */
export const pinnedPartnerCodes = (
  surfacePayload: unknown,
): readonly BoundPartnerCodes[] =>
  (
    surfacePayload as {
      readonly partnerCodes?: readonly BoundPartnerCodes[];
    } | null
  )?.partnerCodes ?? [];
