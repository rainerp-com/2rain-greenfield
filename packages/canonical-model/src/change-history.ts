import { z } from 'zod';

import { active, rows, stateFieldIdOf, target } from './record-fact.js';
import { recordReadQuery } from './record-read-query.js';

/**
 * HISTORY-1: the record types whose page lists its changes: who changed what,
 * when, from which value to which. Nothing is stored for it: every accepted
 * change has left its change document since the platform's first release. A
 * type that is not named here compiles to the bytes it had.
 */

/** A lower runtime does not know the key and would show no list. */
export const CHANGE_HISTORY_OPERATION_READER = 225;
export const MAX_CHANGE_HISTORIES = 128;

export const changeHistorySchemas = (id: z.ZodType<string>) => ({
  changeHistories: z
    .array(z.strictObject({ entityId: id }))
    .min(1)
    .max(MAX_CHANGE_HISTORIES)
    .refine(
      (all) => new Set(all.map((one) => one.entityId)).size === all.length,
      'changeHistories: one entry per record type',
    )
    .optional(),
});

/** One field or link by the name people know, also one no longer offered. */
export interface HistoryField {
  readonly id: string;
  readonly label: string;
  /** A choice or a stage: every value it can have had, by name. */
  readonly options?: readonly { readonly id: string; readonly label: string }[];
  /** A link: the record type it names. */
  readonly target?: string;
  /** A number is compared by its value, a moment is written in more ways than
   * one; anything else is compared as it is stored. */
  readonly compare?: 'number' | 'moment';
}
export interface HistoryType {
  readonly entityId: string;
  readonly label: string;
  /** The read of the record itself, and the right it asks for. */
  readonly readQueryId: string;
  readonly permissionId: string;
  readonly fields: readonly HistoryField[];
  readonly stateFieldId: string | null;
  /** A line: the links to the record it belongs to. */
  readonly parents?: readonly string[];
}
export interface BoundChangeHistory extends HistoryType {
  readonly lines: readonly (HistoryType & { readonly relationId: string })[];
}

export const changeHistoriesOf = (def: unknown): readonly string[] =>
  rows(def, 'changeHistories').map((row) => String(row.entityId));
export const declaresChangeHistory = (def: unknown): boolean =>
  changeHistoriesOf(def).length > 0;

const COMPARED: Readonly<Record<string, 'number' | 'moment'>> = {
  integerFieldType: 'number',
  exactDecimalFieldType: 'number',
  moneyFieldType: 'number',
  quantityFieldType: 'number',
  dateFieldType: 'moment',
  timeFieldType: 'moment',
  dateTimeFieldType: 'moment',
};

function typeOf(def: unknown, entityId: string): HistoryType | null {
  const entity = rows(def, 'entities').find((e) => e.entityId === entityId);
  const read = recordReadQuery(
    { operations: rows(def, 'operations'), queries: rows(def, 'queries') },
    entityId,
  ) as Record<string, unknown> | undefined;
  if (!active(entity) || !read) return null;
  const machine = rows(def, 'stateMachines').find(
    (m) => active(m) && target(m.entity) === entityId,
  );
  const stateFieldId = machine ? stateFieldIdOf(machine) : null;
  const states = rows(machine, 'states').map((state) => ({
    id: String(state.stateId),
    label: String(state.label),
  }));
  const fields = new Map<string, HistoryField>();
  for (const field of rows(def, 'fields')) {
    if (target(field.entity) !== entityId) continue;
    const options = rows(field.fieldType, 'options');
    const compare =
      COMPARED[String((field.fieldType as { kind?: unknown } | null)?.kind)];
    fields.set(String(field.fieldId), {
      id: String(field.fieldId),
      label: String(field.label),
      ...(compare && { compare }),
      ...(options.length && {
        options: options.map((option) => ({
          id: String(option.optionId),
          label: String(option.label),
        })),
      }),
    });
  }
  if (stateFieldId !== null)
    fields.set(stateFieldId, {
      id: stateFieldId,
      label: fields.get(stateFieldId)?.label ?? 'State',
      options: states,
    });
  for (const relation of rows(def, 'relations'))
    if (
      target(relation.sourceEntity) === entityId &&
      relation.ownership !== 'parentScopedChild'
    ) {
      const to = target(relation.targetEntity);
      fields.set(String(relation.relationId), {
        id: String(relation.relationId),
        label: linkLabel(def, String(relation.relationId), to),
        target: to,
      });
    }
  const parents = rows(def, 'relations')
    .filter(
      (r) =>
        target(r.sourceEntity) === entityId &&
        r.ownership === 'parentScopedChild',
    )
    .map((r) => String(r.relationId))
    .sort();
  return {
    entityId,
    label: String(entity.label),
    readQueryId: String(read.queryId),
    permissionId: target(read.permission),
    fields: [...fields.values()].sort((a, b) => (a.id < b.id ? -1 : 1)),
    stateFieldId,
    ...(parents.length && { parents }),
  };
}

/** The name a form gives the link; without one, the type it names. */
function linkLabel(def: unknown, relationId: string, to: string): string {
  const named = (value: unknown): string | undefined => {
    if (Array.isArray(value)) {
      for (const entry of value) {
        const found = named(entry);
        if (found) return found;
      }
      return undefined;
    }
    if (typeof value !== 'object' || value === null) return undefined;
    const row = value as Record<string, unknown>;
    if (
      typeof row.label === 'string' &&
      [row.field, row.fieldId, row.relation, row.relationId].some(
        (at) => at === relationId || target(at) === relationId,
      )
    )
      return row.label;
    return named(Object.values(row));
  };
  return (
    named(rows(def, 'surfaces')) ??
    String(
      rows(def, 'entities').find((e) => e.entityId === to)?.label ?? 'Link',
    )
  );
}

const isLine = (def: unknown, entityId: string) =>
  rows(def, 'relations').some(
    (r) =>
      active(r) &&
      r.ownership === 'parentScopedChild' &&
      target(r.sourceEntity) === entityId,
  );
/** A record type with a page of its own that one plain read answers. */
export function canShowChanges(def: unknown, entityId: string): boolean {
  return (
    !isLine(def, entityId) &&
    typeOf(def, entityId) !== null &&
    rows(def, 'surfaces').some(
      (surface) =>
        active(surface) &&
        surface.surfaceRole === 'record' &&
        surface.archetype === 'record' &&
        rows(def, 'queries').some(
          (query) =>
            query.queryId === target(surface.dataSource) &&
            target(query.sourceEntity) === entityId,
        ),
    )
  );
}

/** What does not hold together, in words, or null. */
export function changeHistoryProblem(
  def: unknown,
): { readonly entityId: string; readonly message: string } | null {
  for (const entityId of changeHistoriesOf(def))
    if (!canShowChanges(def, entityId))
      return {
        entityId,
        message:
          'Changes can be listed on a record type that is in use and has a page of its own; the changes of lines stand on the record they belong to.',
      };
  return null;
}

export const bindChangeHistories = (
  def: unknown,
): readonly BoundChangeHistory[] =>
  bindHistoryTypes(def, changeHistoriesOf(def));

/**
 * LINK-SET-LATER S3: the same reading of a type for what a change of its link
 * will do, whether or not its changes are listed on its page.
 */
export const bindLinkChangeTypes = (
  def: unknown,
  entityIds: readonly string[],
): readonly BoundChangeHistory[] =>
  bindHistoryTypes(
    def,
    [...new Set(entityIds)]
      .filter((entityId) => typeOf(def, entityId) !== null)
      .sort(),
  );
export const linkChangeTypeOf = (
  surfacePayload: unknown,
  entityId: string,
): BoundChangeHistory | undefined =>
  (
    surfacePayload as {
      readonly linkChangeTypes?: readonly BoundChangeHistory[];
    } | null
  )?.linkChangeTypes?.find((one) => one.entityId === entityId);

function bindHistoryTypes(
  def: unknown,
  entityIds: readonly string[],
): readonly BoundChangeHistory[] {
  return entityIds.map((entityId) => ({
    ...typeOf(def, entityId)!,
    lines: rows(def, 'relations')
      .filter(
        (r) =>
          active(r) &&
          r.ownership === 'parentScopedChild' &&
          target(r.targetEntity) === entityId,
      )
      .flatMap((r) => {
        const line = typeOf(def, target(r.sourceEntity));
        return line ? [{ ...line, relationId: String(r.relationId) }] : [];
      })
      .sort((a, b) => (a.entityId < b.entityId ? -1 : 1)),
  }));
}

/** The declaration of one type in a pinned surface payload. */
export const changeHistoryOf = (
  surfacePayload: unknown,
  entityId: string,
): BoundChangeHistory | undefined =>
  (
    surfacePayload as {
      readonly changeHistories?: readonly BoundChangeHistory[];
    } | null
  )?.changeHistories?.find((one) => one.entityId === entityId);

/** Empty; in words already (a choice, a linked record); or as it is stored. */
export type ChangedValue =
  null | { readonly text: string } | { readonly value: unknown };

/** One line of the list, before it is put in words. */
export interface RecordChange {
  readonly at: string;
  /** `at` is the moment by which it had changed: when exactly is not known. */
  readonly unrecorded?: 'before' | 'since';
  readonly who: ChangeAuthor;
  /** The line it was made on; absent for the record itself. */
  readonly line?: { readonly type: string; readonly name: string };
  readonly entityId: string;
  readonly what:
    | {
        readonly kind: 'value';
        readonly fieldId: string;
        readonly label: string;
        readonly from: ChangedValue;
        readonly to: ChangedValue;
        /** The values it is read with (its currency), as they were then. */
        readonly fromValues: Readonly<Record<string, unknown>>;
        readonly toValues: Readonly<Record<string, unknown>>;
        /** The record a line belongs to: it may hold the line's currency. */
        readonly headerValues?: Readonly<Record<string, unknown>>;
      }
    | { readonly kind: 'created' | 'archived' | 'restored' }
    | { readonly kind: 'action'; readonly label: string }
    | {
        /** LOST-UNIT-2: one press of a list: what it was told, as it stood
         * then, and what it made or moved beside the record. */
        readonly kind: 'press';
        readonly label: string;
        readonly told: readonly {
          readonly fieldId: string;
          readonly label: string;
          readonly value: ChangedValue;
        }[];
        readonly values: Readonly<Record<string, unknown>>;
        readonly made: readonly {
          readonly entityId: string;
          readonly name: string;
        }[];
      };
}
export type ChangeAuthor =
  | {
      readonly kind: 'person';
      readonly name: string | null;
      /** Somebody the reader shares no company with: where they work. */
      readonly worksFor?: string;
      readonly assistant?: true;
      /** DOOR-2: the app that asked for it. */
      readonly askedBy?: string;
    }
  /** STANDING-YES-1: a program did it by itself, under a yes that an owner signed
   * beforehand. Nobody confirmed it, and the sentence says so. */
  | { readonly kind: 'standingYes'; readonly says: string }
  /** An app of the company did it by itself. */
  | { readonly kind: 'app'; readonly name: string }
  | { readonly kind: 'automatic' | 'assistant' | 'unrecorded' };

export interface RecordChanges {
  readonly changes: readonly RecordChange[];
  /** Something changed that this person may not see, or is no longer known. */
  readonly leftOut: boolean;
  /** Older changes stand behind these. */
  readonly older: boolean;
  /** Amounts worked out from others changed too, and are not listed. */
  readonly workedOut: boolean;
  /** Known since it was created; from a first known change; or not at all. */
  readonly complete:
    | { readonly kind: 'whole' | 'nothing' }
    | { readonly kind: 'from'; readonly at: string };
  /** The company's time zone; UTC for a record of no company. */
  readonly zone: string;
}
