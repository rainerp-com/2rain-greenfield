/**
 * JOB-RIGHT-1: what an owner says of records that must outlast a change of
 * another one. Both rules stand on the Archive operation of the record type
 * they are about, so a type without one compiles to the bytes it had.
 *
 * - `whileLinked`: while the record this one links to is in one of the named
 *   states, a record of this type in one of its own named states stays as it
 *   is ("while the Job is Agreed, a Section that is Part of the job"). Every
 *   write is refused but the record's own actions: edit, archive, restore,
 *   another link, and every write of its lines.
 * - `afterArchive`: links to this type that stay when a record of it is
 *   archived ("a labour type is no longer offered"). Old records keep it and
 *   can still be edited and restored; a new choice of it is refused, as of any
 *   archived record.
 */
import { z } from 'zod';

import {
  active,
  isBookedType,
  linkedStateSource,
  rows,
  target,
  type Json,
} from './record-fact.js';

/** A lower runtime would archive what was agreed. */
export const KEPT_RECORDS_OPERATION_READER = 215;

/** The writer's one refusal code for a write `whileLinked` holds back. */
export const RECORD_KEPT = 'MODULE_RECORD_KEPT';
export const MAX_KEPT_WHILE = 4;
export const MAX_KEPT_LINKS = 40;

// The language schemas import this file, so it declares its own ID shape.
const id = z
  .string()
  .min(5)
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );
const ids = (most: number) => z.array(id).min(1).max(most);

const declaredWhile = {
  /** A single stored link of the record type. */
  relationId: id,
  /** States of the linked record type. */
  linkedStateIds: ids(12),
  /** States of this record type. */
  stateIds: ids(12),
};
export const KeptWhileDefinition = z.strictObject(declaredWhile);
export type KeptWhileDefinition = z.infer<typeof KeptWhileDefinition>;
export const KeptRecordsDefinition = z.strictObject({
  whileLinked: z
    .array(KeptWhileDefinition)
    .min(1)
    .max(MAX_KEPT_WHILE)
    .optional(),
  afterArchive: ids(MAX_KEPT_LINKS).optional(),
});
export type KeptRecordsDefinition = z.infer<typeof KeptRecordsDefinition>;

const CompiledKeptWhile = z.strictObject({
  ...declaredWhile,
  stateFieldId: id,
  linkedEntityId: id,
  linkedStateFieldId: id,
  /** Its line tables, and the line tables of those, each by its parent link. */
  lines: z.array(
    z.strictObject({ entityId: id, relationId: id, parentEntityId: id }),
  ),
});
export type CompiledKeptWhile = z.infer<typeof CompiledKeptWhile>;
/** The compiled rules an Archive operation's catalog effect carries. */
export const CompiledKeptRecords = z.strictObject({
  whileLinked: z.array(CompiledKeptWhile).min(1).max(MAX_KEPT_WHILE).optional(),
  afterArchive: ids(MAX_KEPT_LINKS).optional(),
});
export type CompiledKeptRecords = z.infer<typeof CompiledKeptRecords>;

const effectOf = (operation: Json) => operation.effect as Json | undefined;
/** The live Archive operation of a record type, in a design or a catalog. */
export const archiveOperationOf = (
  source: unknown,
  entityId: string,
): Json | undefined =>
  rows(source, 'operations').find(
    (op) =>
      active(op) &&
      effectOf(op)?.kind === 'archiveRecordEffect' &&
      target(effectOf(op)!.entity) === entityId,
  );
const keepsOf = (operation: Json) =>
  effectOf(operation)?.keeps as KeptRecordsDefinition | undefined;

/** Presence is decided from the declaration, never from a floor. */
export const declaresKeptRecords = (revision: unknown): boolean =>
  rows(revision, 'operations').some((op) => active(op) && keepsOf(op));

/** Every link that stays when the record it names is archived. */
export const linksKeptAfterArchive = (source: unknown): ReadonlySet<string> =>
  new Set(
    rows(source, 'operations').flatMap((op) =>
      active(op) ? (keepsOf(op)?.afterArchive ?? []) : [],
    ),
  );

const machineOf = (revision: unknown, entityId: string) =>
  rows(revision, 'stateMachines').find(
    (m) => active(m) && target(m.entity) === entityId,
  );
const stateIdsOf = (machine: Json) =>
  rows(machine, 'states').map((s) => String(s.stateId));

function linesOf(revision: unknown, entityId: string) {
  const found: CompiledKeptWhile['lines'] = [];
  const parents = [entityId];
  for (const parent of parents)
    for (const r of rows(revision, 'relations')) {
      const line = target(r.sourceEntity);
      if (
        !active(r) ||
        r.ownership !== 'parentScopedChild' ||
        target(r.targetEntity) !== parent ||
        parents.includes(line)
      )
        continue;
      parents.push(line);
      found.push({
        entityId: line,
        relationId: String(r.relationId),
        parentEntityId: parent,
      });
    }
  return found;
}

/** A link of this type the first rule can be put on. */
export interface KeptWhileLink {
  readonly relationId: string;
  readonly linkedEntityId: string;
  readonly linkedStateFieldId: string;
  readonly stateFieldId: string;
  /** The states either side offers: never the first one. */
  readonly linkedStateIds: readonly string[];
  readonly stateIds: readonly string[];
}
export function keptWhileLinks(
  revision: unknown,
  entityId: string,
): KeptWhileLink[] {
  const machine = machineOf(revision, entityId);
  if (
    !machine ||
    !/:entity\.custom_/u.test(entityId) ||
    !archiveOperationOf(revision, entityId) ||
    rows(revision, 'relations').some(
      (r) =>
        active(r) &&
        r.ownership === 'parentScopedChild' &&
        target(r.sourceEntity) === entityId,
    )
  )
    return [];
  const later = (of: Json) =>
    stateIdsOf(of).filter((state) => state !== target(of.initialState));
  return rows(revision, 'relations').flatMap((r) => {
    const relationId = String(r.relationId);
    const source = linkedStateSource(revision, entityId, relationId);
    const linked = source && machineOf(revision, source.targetEntityId);
    return source && linked && r.ownership !== 'parentScopedChild'
      ? [
          {
            relationId,
            linkedEntityId: source.targetEntityId,
            linkedStateFieldId: source.stateFieldId,
            stateFieldId: String(
              (machine.stateField as Json | undefined)?.fieldId ??
                String(machine.machineId).replace(':', ':derived_state_field.'),
            ),
            linkedStateIds: later(linked),
            stateIds: later(machine),
          },
        ]
      : [];
  });
}

/** Every ID a part of the design names, but in what only shows or reads it. */
function namedIn(revision: unknown): ReadonlySet<string> {
  const shown = new Set([
    'relations',
    'fields',
    'surfaces',
    'queries',
    'permissions',
    'entities',
    'formulaRules',
    'package',
  ]);
  const found = new Set<string>();
  const walk = (value: unknown): void => {
    if (typeof value === 'string') found.add(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object')
      for (const [key, part] of Object.entries(value))
        // The generic "set this link", and these rules themselves.
        if (key !== 'keeps') walk(part);
  };
  for (const [key, part] of Object.entries(revision as Json))
    if (!shown.has(key))
      walk(
        key === 'operations'
          ? rows(revision, 'operations').map((op) =>
              effectOf(op)?.kind === 'setRelationEffect'
                ? null
                : // What an input or a formula reads stays readable.
                  { ...op, inputContract: null },
            )
          : part,
      );
  return found;
}

/**
 * The links to a record type that may stay when a record of it is archived.
 * A type that is booked or whose link something else rests on (a posting, a
 * stock slip, a count, a linked step, a rule on an action) is not offered:
 * there an archived record would be missed by more than a list.
 */
export function endingLinks(revision: unknown, entityId: string): Json[] {
  if (
    !/:entity\.custom_/u.test(entityId) ||
    !archiveOperationOf(revision, entityId) ||
    isBookedType(revision, entityId)
  )
    return [];
  const links = rows(revision, 'relations').filter(
    (r) =>
      active(r) &&
      r.cardinality === 'manyToOne' &&
      r.ownership === 'reference' &&
      r.archiveBehavior === 'restrict' &&
      target(r.targetEntity) === entityId &&
      target(r.sourceEntity) !== entityId &&
      /:entity\.custom_/u.test(target(r.sourceEntity)),
  );
  if (!links.length) return [];
  const named = namedIn(revision);
  // The first rule reads the linked record's stage, so that record stays live.
  const kept = new Set(
    rows(revision, 'operations').flatMap((op) =>
      (keepsOf(op)?.whileLinked ?? []).map((one) => one.relationId),
    ),
  );
  return links.filter((r) => {
    const relationId = String(r.relationId);
    return !named.has(relationId) && !kept.has(relationId);
  });
}

/** Why a declared rule cannot be kept, or null (the compiler). */
export function keptRecordsProblem(
  revision: unknown,
): { readonly subject: string; readonly rule: string } | null {
  for (const operation of rows(revision, 'operations').filter(active)) {
    const keeps = keepsOf(operation);
    if (!keeps) continue;
    const subject = String(operation.operationId);
    const entityId = target(effectOf(operation)!.entity);
    const links = keptWhileLinks(revision, entityId);
    const whole = (keeps.whileLinked ?? []).every((one) => {
      const link = links.find((l) => l.relationId === one.relationId);
      return (
        link &&
        one.stateIds.every((state) => link.stateIds.includes(state)) &&
        one.linkedStateIds.every((state) => link.linkedStateIds.includes(state))
      );
    });
    if (
      !whole ||
      new Set((keeps.whileLinked ?? []).map((one) => one.relationId)).size !==
        (keeps.whileLinked ?? []).length
    )
      return {
        subject,
        rule: 'a record is kept while a record it links to is in a stage: one link each, to a type with stages that the same company owns and people can read, and never in the first stage of either type',
      };
    const ending = new Set(
      endingLinks(revision, entityId).map((r) => String(r.relationId)),
    );
    if ((keeps.afterArchive ?? []).some((one) => !ending.has(one)))
      return {
        subject,
        rule: 'a link stays after an archive only where it is an optional or required reference from a record type the owner built, to one that is not booked, and no posting, stock slip, count, linked step or rule on an action rests on it',
      };
  }
  return null;
}

/** The compiled rules; null when a declared one cannot be compiled. */
export function compiledKeptRecords(
  revision: unknown,
  entityId: string,
  keeps: KeptRecordsDefinition,
): CompiledKeptRecords | null {
  const links = keptWhileLinks(revision, entityId);
  const whileLinked = (keeps.whileLinked ?? []).flatMap((one) => {
    const link = links.find((l) => l.relationId === one.relationId);
    return link
      ? [
          {
            relationId: one.relationId,
            linkedStateIds: [...one.linkedStateIds],
            stateIds: [...one.stateIds],
            stateFieldId: link.stateFieldId,
            linkedEntityId: link.linkedEntityId,
            linkedStateFieldId: link.linkedStateFieldId,
            lines: linesOf(revision, entityId),
          },
        ]
      : [];
  });
  if (whileLinked.length !== (keeps.whileLinked ?? []).length) return null;
  return {
    ...(whileLinked.length ? { whileLinked } : {}),
    ...(keeps.afterArchive ? { afterArchive: [...keeps.afterArchive] } : {}),
  };
}

const list = (labels: readonly string[], word: 'and' | 'or') =>
  labels.length <= 1
    ? (labels[0] ?? '')
    : `${labels.slice(0, -1).join(', ')} ${word} ${labels.at(-1)!}`;

/** The labels a sentence about `whileLinked` needs, from any definition. */
export function keptWhileWords(
  definition: unknown,
  entityId: string,
  rule: Pick<CompiledKeptWhile, 'linkedStateIds' | 'stateIds'> & {
    readonly linkedEntityId: string;
  },
) {
  const label = (of: string) =>
    String(
      rows(definition, 'entities').find((e) => e.entityId === of)?.label ??
        'record',
    );
  const machine = (of: string) => machineOf(definition, of) ?? {};
  const states = (of: string, wanted: readonly string[]) =>
    rows(machine(of), 'states')
      .filter((s) => wanted.includes(String(s.stateId)))
      .map((s) => String(s.label));
  /** The actions that lead out of these states of a type. */
  const waysOut = (of: string, from: readonly string[]) => [
    ...new Set(
      rows(machine(of), 'transitions')
        .filter(
          (t) =>
            from.includes(target(t.fromState)) &&
            !from.includes(target(t.toState)),
        )
        .map((t) => String(t.label)),
    ),
  ];
  return {
    type: label(entityId),
    linked: label(rule.linkedEntityId),
    states: states(entityId, rule.stateIds),
    linkedStates: states(rule.linkedEntityId, rule.linkedStateIds),
    own: waysOut(entityId, rule.stateIds),
    back: waysOut(rule.linkedEntityId, rule.linkedStateIds),
  };
}
type Words = ReturnType<typeof keptWhileWords>;
const quoted = (labels: readonly string[], word: 'and' | 'or') =>
  list(
    labels.map((one) => `“${one}”`),
    word,
  );

export const KEPT_SENTENCES = Object.freeze({
  /** What the owner, the assistant and the approver read. */
  whileLinked: (w: Words) =>
    `While the linked ${w.linked} is ${list(w.linkedStates, 'or')}, a ${w.type} record that is ${list(w.states, 'or')} stays as it is: nobody can edit, archive or restore it, link it to another ${w.linked}, or add, change or remove its lines. A ${w.type} record in another stage is not affected. ${
      w.own.length
        ? `Its own actions still work, and ${quoted(w.own, 'and')} ${w.own.length > 1 ? 'take' : 'takes'} it out of ${w.states.length > 1 ? 'these stages' : 'this stage'}: put a rule on ${w.own.length > 1 ? 'them' : 'it'} if that must wait too.`
        : 'No action of its own takes it out of there.'
    }`,
  whileLinkedEnds: (w: Words) =>
    `A ${w.type} record no longer stays as it is while the linked ${w.linked} is ${list(w.linkedStates, 'or')}: it can be edited, archived and restored again.`,
  /** The refusal. It says the rule and not where the linked record stands,
   * which the person may not be allowed to know. */
  refused: (w: Words) =>
    `This ${w.type} record is ${list(w.states, 'or')}. While its ${w.linked} is ${list(w.linkedStates, 'or')} it stays as it was agreed, with its lines. Nothing was changed.${
      w.back.length
        ? ` To change it, first use ${quoted(w.back, 'or')} on the ${w.linked}.`
        : ''
    }`,
  busy: (w: Words) =>
    `The ${w.linked} of this ${w.type} record is being changed by somebody else at this moment. Nothing was changed. Try again.`,
  afterArchive: (type: string, holders: readonly string[]) =>
    `A ${type} record can be archived while ${list(holders, 'and')} still name it: it is then no longer offered. Old ${list(holders, 'and')} keep it, with its name and what they read from it, and can still be edited. Nobody can choose it for a new one. Restoring it offers it again.`,
  afterArchiveEnds: (type: string, holders: readonly string[]) =>
    `A ${type} record can no longer be archived while ${list(holders, 'or')} name it. One that is archived already stays archived.`,
});

/** What a change adds to or takes off these rules, in words (render.ts). */
export function keptRecordLines(from: unknown, to: unknown): string[] {
  const said = (definition: unknown) => {
    const found = new Map<
      string,
      { readonly now: string; readonly over: string }
    >();
    for (const operation of rows(definition, 'operations').filter(active)) {
      const keeps = keepsOf(operation);
      if (!keeps) continue;
      const entityId = target(effectOf(operation)!.entity);
      for (const rule of keeps.whileLinked ?? []) {
        const relation = rows(definition, 'relations').find(
          (r) => r.relationId === rule.relationId,
        );
        const words = keptWhileWords(definition, entityId, {
          ...rule,
          linkedEntityId: target(relation?.targetEntity),
        });
        found.set(`${entityId}:${rule.relationId}`, {
          now: KEPT_SENTENCES.whileLinked(words),
          over: KEPT_SENTENCES.whileLinkedEnds(words),
        });
      }
      if (keeps.afterArchive) {
        const label = (of: string) =>
          String(
            rows(definition, 'entities').find((e) => e.entityId === of)?.label,
          );
        const holders = [
          ...new Set(
            rows(definition, 'relations')
              .filter((r) => keeps.afterArchive!.includes(String(r.relationId)))
              .map((r) => label(target(r.sourceEntity))),
          ),
        ];
        found.set(`${entityId}:after`, {
          now: KEPT_SENTENCES.afterArchive(label(entityId), holders),
          over: KEPT_SENTENCES.afterArchiveEnds(label(entityId), holders),
        });
      }
    }
    return found;
  };
  const before = said(from);
  const after = said(to);
  return [
    ...[...after].flatMap(([key, one]) =>
      before.get(key)?.now === one.now ? [] : [one.now],
    ),
    ...[...before].flatMap(([key, one]) => (after.has(key) ? [] : [one.over])),
  ];
}
