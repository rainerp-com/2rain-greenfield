import { z } from 'zod';

import { nameListOf, ownList, partnerCodeTexts } from './partner-codes.js';
import { active, rows, target } from './record-fact.js';
import { normalizeSearchText } from './search-key.js';

/**
 * OTHER-NAMES-1: a company says of a record type that its rows are other names:
 * a link says of which record, a text holds the name. Without a link the rows
 * are words that mean the same ("skid steer = skidsteer = compact loader"), for
 * every search. The rows are ordinary records, under the rights of their type;
 * the design only says how they are read. A type not named here compiles to the
 * bytes it had.
 *
 * A list that says its records are found by a line of theirs (`searchChildren`:
 * the aliases of an item) says the same, and is read by the same block.
 */

/** A lower runtime does not know the key and would find nothing by a name. */
export const OTHER_NAMES_OPERATION_READER = 417;
export const MAX_OTHER_NAME_TYPES = 64;

export const otherNameSchemas = (id: z.ZodType<string>) => ({
  otherNames: z
    .array(
      z.strictObject({
        /** The type whose rows are names, or words. */
        entityId: id,
        /** Its link to the record that is called so; none: words. */
        thingRelationId: id.optional(),
        nameFieldId: id,
      }),
    )
    .min(1)
    .max(MAX_OTHER_NAME_TYPES)
    .refine(
      (all) => new Set(all.map((one) => one.entityId)).size === all.length,
      'otherNames: one entry per record type',
    )
    .optional(),
});

export interface OtherNameType {
  readonly entityId: string;
  readonly thingRelationId?: string;
  readonly nameFieldId: string;
}
export const otherNamesOf = (def: unknown): readonly OtherNameType[] =>
  rows(def, 'otherNames').map((row) => ({
    entityId: String(row.entityId),
    ...(typeof row.thingRelationId === 'string' && {
      thingRelationId: row.thingRelationId,
    }),
    nameFieldId: String(row.nameFieldId),
  }));
export const declaresOtherNames = (def: unknown): boolean =>
  otherNamesOf(def).length > 0;

const typeOf = (def: unknown, entityId: string) =>
  rows(def, 'entities').find((one) => one.entityId === entityId && active(one));
const linkOf = (def: unknown, relationId: string) =>
  rows(def, 'relations').find(
    (one) => one.relationId === relationId && active(one),
  );
/** Whether a type's own list reads one company at a time. */
export const readsOneCompany = (def: unknown, entityId: string): boolean =>
  ownList(def, entityId)?.legalEntityScope !== undefined;

/** The links by which rows of a type can be names: always there, and to records
 * that stand in the same company, or that all companies share as these do. A
 * name of one company on a record of all would tell the others that it is
 * there. */
export const otherNameLinks = (def: unknown, entityId: string) =>
  rows(def, 'relations').filter((one) => {
    const thing = target(one.targetEntity);
    return (
      active(one) &&
      target(one.sourceEntity) === entityId &&
      one.required === true &&
      thing !== entityId &&
      typeOf(def, thing) !== undefined &&
      ownList(def, thing) !== undefined &&
      readsOneCompany(def, thing) === readsOneCompany(def, entityId)
    );
  });

/** The text of a type that can hold a name: one every record must have. */
export const otherNameText = (def: unknown, entityId: string) =>
  partnerCodeTexts(def, entityId).find((one) => one.presence === 'required');

/** Types whose records are found by a line of theirs, as a list says itself. */
export const namedByTheirList = (def: unknown): ReadonlySet<string> => {
  const typeOfQuery = new Map(
    rows(def, 'queries').map((one) => [
      String(one.queryId),
      target(one.sourceEntity),
    ]),
  );
  return new Set(
    rows(def, 'surfaces').flatMap((surface) =>
      active(surface) && rows(surface.list, 'searchChildren').length
        ? [typeOfQuery.get(target(surface.dataSource)) ?? '']
        : [],
    ),
  );
};

/** Null: records of the type can have other names. Otherwise why not. */
export function namedThingRefusal(
  def: unknown,
  entityId: string,
): string | null {
  if (!typeOf(def, entityId)) return 'it is not in use';
  if (!nameListOf(def, entityId))
    return 'it has no list of its own to search, or no name';
  if (
    rows(def, 'relations').some(
      (one) =>
        active(one) &&
        target(one.sourceEntity) === entityId &&
        one.ownership === 'parentScopedChild',
    )
  )
    return 'its records are lines of another record';
  if (otherNamesOf(def).some((one) => one.entityId === entityId))
    return 'its own records are names';
  return null;
}

/** Why these rows cannot be names in this way, as a sentence, or null. */
export function otherNameRefusal(
  def: unknown,
  type: OtherNameType,
): string | null {
  const { entityId, thingRelationId, nameFieldId } = type;
  if (!typeOf(def, entityId)) return 'The record type is not in use.';
  if (!ownList(def, entityId)) return 'Its records have no list of their own.';
  const text = partnerCodeTexts(def, entityId).find(
    (one) => one.fieldId === nameFieldId,
  );
  if (text?.presence !== 'required')
    return 'Choose a text for the name that every one of its records must have.';
  if (thingRelationId === undefined) return null;
  const link = otherNameLinks(def, entityId).find(
    (one) => one.relationId === thingRelationId,
  );
  if (!link)
    return 'Choose a link that every one of its records must have, to records of the same company, or shared by all companies as these are.';
  const why = namedThingRefusal(def, target(link.targetEntity));
  return why ? `The record that is called so cannot be, because ${why}.` : null;
}

export function otherNameProblem(
  def: unknown,
): { readonly entityId: string; readonly message: string } | null {
  for (const type of otherNamesOf(def)) {
    const message = otherNameRefusal(def, type);
    if (message) return { entityId: type.entityId, message };
  }
  return null;
}

export interface BoundOtherNames extends OtherNameType {
  /** The type's own list, with its own right: who may see the names. */
  readonly listQueryId: string;
  /** Null: the rows are words that mean the same. */
  readonly thing: {
    readonly entityId: string;
    readonly relationId: string;
    /** The list of those records, and the field they are called by. */
    readonly queryId: string;
    readonly fieldId: string;
    /** The names are lines of it, and not records that link to it. */
    readonly lines: boolean;
  } | null;
  /** The company said it, by the block; false: a list says it of itself. */
  readonly declared: boolean;
}

export const bindOtherNames = (def: unknown): readonly BoundOtherNames[] =>
  otherNamesOf(def).map((type) => {
    const entityId =
      type.thingRelationId === undefined
        ? null
        : target(linkOf(def, type.thingRelationId)?.targetEntity);
    return {
      ...type,
      listQueryId: String(ownList(def, type.entityId)!.queryId),
      declared: true,
      thing:
        entityId === null
          ? null
          : {
              entityId,
              relationId: type.thingRelationId!,
              ...nameListOf(def, entityId)!,
              lines:
                linkOf(def, type.thingRelationId!)?.ownership ===
                'parentScopedChild',
            },
    };
  });

interface PinnedSurfaces {
  readonly otherNames?: readonly BoundOtherNames[];
  readonly surfaces?: readonly {
    readonly lifecycle?: string;
    readonly dataSourceQueryId?: string;
    readonly list?: {
      readonly searchChildren?: unknown;
      readonly columns?: unknown;
    };
  }[];
}
/** Every type whose rows are names, of a pinned design: those a company said,
 * and those a list says of itself. `typeOfQuery`: the type a query reads. */
export function pinnedOtherNames(
  surfacePayload: unknown,
  typeOfQuery: (queryId: string) => string | undefined,
): readonly BoundOtherNames[] {
  const payload = (surfacePayload ?? {}) as PinnedSurfaces;
  const all = [...(payload.otherNames ?? [])];
  for (const surface of payload.surfaces ?? []) {
    if (surface.lifecycle === 'retired') continue;
    for (const child of rows(surface.list, 'searchChildren')) {
      const listQueryId = target(child.query);
      const [entityId, thing] = [
        typeOfQuery(listQueryId),
        typeOfQuery(String(surface.dataSourceQueryId)),
      ];
      if (!entityId || !thing || all.some((one) => one.entityId === entityId))
        continue;
      const relationId = String(child.relation);
      const title = rows(surface.list, 'columns').find(
        ({ role }) => role === 'title',
      );
      if (!title) continue;
      all.push({
        entityId,
        nameFieldId: String(child.field),
        listQueryId,
        declared: false,
        thingRelationId: relationId,
        thing: {
          entityId: thing,
          relationId,
          queryId: String(surface.dataSourceQueryId),
          fieldId: String(title.field),
          lines: true,
        },
      });
    }
  }
  return all;
}

/** Between two words that mean the same, on one row of the list. */
const BETWEEN = /[=;,\n]+/u;
/** So many other texts one search also looks for. */
export const MOST_OTHER_TEXTS = 12;

/** Whether a row says at least two different words. */
export const sameWordsOf = (row: string): readonly string[] => {
  const seen = new Set<string>();
  return row
    .split(BETWEEN)
    .map((word) => word.trim().replaceAll(/\s+/gu, ' '))
    .filter((word) => {
      const key = normalizeSearchText(word);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
};

/** Every run of whole words of a text, folded: what an entry of the word list
 * has to be, whole, to say something about it. */
export function wordRuns(text: string): readonly string[] {
  const keys = text.split(/\s+/u).map(normalizeSearchText).slice(0, 40);
  const runs = new Set<string>();
  for (let at = 0; at < keys.length; at += 1)
    for (let end = at + 1; end <= Math.min(keys.length, at + 8); end += 1)
      runs.add(keys.slice(at, end).join(''));
  runs.delete('');
  return [...runs];
}

/**
 * What a search for this text also looks for: the text with whole words of it
 * changed for others that mean the same. "skid steer bucket" is also "compact
 * loader bucket". The spaces between words make no difference, a part of a word
 * is no word.
 */
export function otherTexts(
  text: string,
  list: readonly string[],
): readonly string[] {
  // Each word of the list is folded once, however long the text is.
  const groupsOf = new Map<string, (readonly string[])[]>();
  let longest = 0;
  for (const row of list) {
    const group = sameWordsOf(row);
    if (group.length < 2) continue;
    for (const word of group) {
      const key = normalizeSearchText(word);
      longest = Math.max(longest, key.length);
      groupsOf.set(key, [...(groupsOf.get(key) ?? []), group]);
    }
  }
  if (!groupsOf.size) return [];
  const known = new Set([normalizeSearchText(text)]);
  const found: string[] = [];
  // Twice: the words of one row may stand on another one too, and a text may
  // hold two that are on the list.
  let from = [text];
  for (let round = 0; round < 2; round += 1) {
    const next: string[] = [];
    for (const one of from) {
      const words = one.split(/\s+/u).filter(Boolean);
      const keys = words.map(normalizeSearchText);
      for (let at = 0; at < words.length; at += 1)
        for (let end = at + 1; end <= words.length; end += 1) {
          const key = keys.slice(at, end).join('');
          if (key.length > longest) break;
          if (!key || !keys[at] || !keys[end - 1]) continue;
          for (const group of groupsOf.get(key) ?? []) {
            for (const word of group) {
              const other = [
                ...words.slice(0, at),
                word,
                ...words.slice(end),
              ].join(' ');
              const compact = normalizeSearchText(other);
              if (known.has(compact)) continue;
              known.add(compact);
              next.push(other);
              found.push(other);
              if (found.length === MOST_OTHER_TEXTS) return found;
            }
          }
        }
    }
    from = next;
  }
  return found;
}
