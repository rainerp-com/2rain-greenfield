import {
  docgenLineNumberFieldId,
  documentGenerationCopyProblem,
  documentGenerationUnfilled,
  type DocumentGenerationHolder,
} from './document-generation.js';
import {
  mergedSteps,
  stepsOfMove,
  type MergedDesign,
  type MergedStep,
} from './merged-steps.js';
import { lineAnswersOf } from './move-condition.js';
import type { OpenedRecordDefinition } from './opened-record-schema.js';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';

export * from './opened-record-schema.js';

type Json = Record<string, unknown>;
const rows = (source: unknown, key: string): Json[] => {
  const value = (source as Json | null)?.[key];
  return Array.isArray(value) ? (value as Json[]) : [];
};
const active = (row: Json | undefined): row is Json =>
  row !== undefined && row.lifecycle !== 'retired';
const target = (value: unknown) =>
  String((value as Json | undefined)?.targetId ?? '');

export const opensOf = (operation: unknown): OpenedRecordDefinition | null =>
  ((operation as { opens?: OpenedRecordDefinition } | undefined)?.opens ??
    null) as OpenedRecordDefinition | null;

/** Presence is decided from the declaration, never from a floor. */
export const declaresOpenedRecords = (revision: unknown): boolean =>
  rows(revision, 'operations').some((op) => active(op) && opensOf(op) !== null);

/** The Return of a unit booking: its owner type and what it books. */
export function returnedUnitBooking(
  operation: unknown,
): { readonly owner: string; readonly booked: string } | null {
  const b = (operation as Json | undefined)?.booking as Json | undefined;
  return b?.bindingVersion === 'booking.fulfilment/v1' &&
    b.operation === 'return' &&
    b.kind === 'unit'
    ? { owner: String(b.ownerEntity), booked: String(b.resourceEntity) }
    : null;
}

/** MADE-UNIT-1: finished goods whose pieces get a record of their own. */
export const declaresFinishedPieces = (revision: unknown): boolean =>
  rows(revision, 'operations').some(
    (op) =>
      active(op) &&
      opensOf(op) !== null &&
      finishedPiece(revision, op) !== null,
  );

/** MADE-UNIT-1: a paper that moves stock or money is no record of a piece. */
export const isPostedPaper = (revision: unknown, entityId: string): boolean =>
  rows(revision, 'operations').some((op) => {
    const block = op.documentPosting as Json | undefined;
    return (
      active(op) &&
      block !== undefined &&
      block.custody === undefined &&
      (block.header as Json).entity === entityId
    );
  });

/** What brings a booked unit back: its Return, or an exchange, by which the
 * one that was out comes back while the booking goes on with another. */
export function comesBackBy(
  operation: unknown,
): { readonly owner: string; readonly booked: string } | null {
  const b = (operation as Json | undefined)?.booking as Json | undefined;
  return (
    returnedUnitBooking(operation) ??
    (b?.operation === 'swap' && b.kind === 'unit'
      ? { owner: String(b.ownerEntity), booked: String(b.resourceEntity) }
      : null)
  );
}

/** MADE-UNIT-1: what one line of finished goods names, for the record made of
 * that piece. */
export interface FinishedPiece {
  /** The line's own type, and the type of the record it was made on. */
  readonly line: string;
  readonly madeOn: string;
  /** The line's links to the item and the place, and its number. */
  readonly item: string;
  readonly place: string;
  readonly number: string | null;
}

/** "Put into stock" of finished goods, or null for any other operation. */
export function finishedPiece(
  revision: unknown,
  operation: unknown,
): (FinishedPiece & { readonly record: string }) | null {
  const block = (operation as Json | undefined)?.documentPosting as
    Json | undefined;
  if (block?.effect !== 'receive' || block.gathers === undefined) return null;
  const roles = block.roles as Record<string, string>;
  const record = String((block.header as Json).entity);
  const line = lineTableOf(
    revision,
    String((block.lines as Json).relation),
    record,
  );
  const madeOn = relationOf(revision, String(roles.costObject));
  return line && madeOn
    ? {
        record,
        line,
        madeOn: target(madeOn.targetEntity),
        item: String(roles.item),
        place: String(roles.location),
        number: roles.trackingNumber ?? null,
      }
    : null;
}
/**
 * OPENED-FILLS-1: the Confirm of a booking of one tracked unit. What it opens
 * names the unit booked, which no earlier step knows. Only where the same role
 * has a Return: that one's state read answers for the booking.
 */
export function confirmedUnitBooking(
  revision: unknown,
  operation: unknown,
): { readonly owner: string; readonly booked: string } | null {
  const b = (operation as Json | undefined)?.booking as Json | undefined;
  return b?.bindingVersion === 'booking.commitment/v1' &&
    b.operation === 'confirm' &&
    b.kind === 'unit' &&
    rows(revision, 'operations').some(
      (one) =>
        active(one) &&
        one.confirmation === 'humanRequired' &&
        returnedUnitBooking(one) !== null &&
        (one.booking as Json).slotId === b.slotId,
    )
    ? { owner: String(b.ownerEntity), booked: String(b.resourceEntity) }
    : null;
}
/** Does any Confirm open a record? */
export const declaresOpeningConfirms = (revision: unknown): boolean =>
  rows(revision, 'operations').some(
    (op) =>
      active(op) &&
      opensOf(op) !== null &&
      confirmedUnitBooking(revision, op) !== null,
  );

/** The step a record may be opened by: its record type, and what it books. */
export function openingStep(
  revision: unknown,
  operation: Json,
): {
  readonly record: string;
  readonly booked: string | null;
  /** MADE-UNIT-1: the step puts a finished piece into stock. */
  readonly piece?: FinishedPiece;
} | null {
  if (!active(operation) || operation.confirmation !== 'humanRequired')
    return null;
  const piece = finishedPiece(revision, operation);
  if (piece) return { record: piece.record, booked: null, piece };
  const unit =
    comesBackBy(operation) ?? confirmedUnitBooking(revision, operation);
  if (unit) return { record: unit.owner, booked: unit.booked };
  const effect = operation.effect as Json | undefined;
  if (effect?.kind !== 'transitionStateEffect') return null;
  const transitionId = target(effect.transition);
  const machine = rows(revision, 'stateMachines').find(
    (m) =>
      active(m) &&
      rows(m, 'transitions').some((t) => t.transitionId === transitionId),
  );
  const transition =
    machine &&
    rows(machine, 'transitions').find((t) => t.transitionId === transitionId);
  // A move with an approval is made by the approval's own route, and one that
  // asks for values cannot be reviewed beside a second record yet.
  return !machine || transition?.approval || transition?.argumentFields
    ? null
    : { record: target(machine.entity), booked: null };
}

/** Why a Confirm that a booking set presses for its members opens nothing. */
export const SET_AND_OPENED_RECORD =
  'This booking is confirmed together with others as one set, and the set would open no record. Take it out of the set, or open the record from another action.';
const isEngineStep = (step: MergedStep) => step.operationKind === 'action';
/** STEPS-1: why an action does not do both, for the form and the compiler. */
export const LIST_AND_OPENED_RECORD =
  'An action that opens a record cannot also set a field, make or post a draft, or use the clock. Take one of them off, or do it from another action.';
/** Does this move's list have an engine action (a draft, or the clock)? */
export function hasEngineStep(revision: unknown, operation: unknown): boolean {
  const moved = target((operation as { effect?: Json }).effect?.transition);
  const design = mergedSteps(revision);
  return rows(design, 'stateMachines')
    .filter(active)
    .flatMap((machine) => rows(machine, 'transitions'))
    .some(
      (t) =>
        t.transitionId === moved && stepsOfMove(design, t).some(isEngineStep),
    );
}

/** A person's move of a type out of its first stage, that needs nothing else. */
export function firstMovesOf(
  revision: unknown,
  entityId: string,
): readonly { readonly operationId: string; readonly label: string }[] {
  const design = mergedSteps(revision);
  const machine = rows(design, 'stateMachines').find(
    (m) => active(m) && target(m.entity) === entityId,
  );
  if (!machine) return [];
  const first = target(machine.initialState);
  return rows(machine, 'transitions').flatMap((t) => {
    if (target(t.fromState) !== first || t.approval || t.argumentFields)
      return [];
    const operation = rows(revision, 'operations').find(
      (op) =>
        active(op) &&
        op.confirmation === 'humanRequired' &&
        opensOf(op) === null &&
        target((op.effect as Json | undefined)?.transition) === t.transitionId,
    );
    // An engine action makes a draft the person reads first; here nobody would.
    // COMPANY-RULES-1: nor would anybody read what a rule asks for.
    if (stepsOfMove(design, t).some((step) => isEngineStep(step) || step.rule))
      return [];
    return operation
      ? [{ operationId: String(operation.operationId), label: String(t.label) }]
      : [];
  });
}

const holder = (
  revision: unknown,
  entityId: string,
): DocumentGenerationHolder => ({
  entityId,
  label: String(
    rows(revision, 'entities').find((e) => e.entityId === entityId)?.label ??
      entityId,
  ),
});
const relationOf = (revision: unknown, relationId: string) =>
  rows(revision, 'relations').find(
    (r) => r.relationId === relationId && active(r),
  );

/** The line entity of a line table whose parent is `parent`, or null. */
export function lineTableOf(
  revision: unknown,
  relationId: string,
  parent: string,
): string | null {
  const relation = relationOf(revision, relationId);
  return relation?.ownership === 'parentScopedChild' &&
    target(relation.targetEntity) === parent
    ? target(relation.sourceEntity)
    : null;
}

/** The types whose fields and links a step's record may be filled from. */
export const openingSources = (
  step: NonNullable<ReturnType<typeof openingStep>>,
): readonly string[] => [
  step.record,
  ...(step.booked ? [step.booked] : []),
  ...(step.piece ? [step.piece.line, step.piece.madeOn] : []),
];

/** The one of `sources` a field or link belongs to; the first when none. */
export function ownerOf(
  revision: unknown,
  partId: string,
  sources: readonly string[],
): string {
  const field = rows(revision, 'fields').find((f) => f.fieldId === partId);
  const relation = rows(revision, 'relations').find(
    (r) => r.relationId === partId,
  );
  const owner = field ? target(field.entity) : target(relation?.sourceEntity);
  return sources.includes(owner) ? owner : sources[0]!;
}

/** Why the copies between two types cannot all be made, or null. */
function copiesProblem(
  revision: VersionedNormalizedApplicationPackage,
  copies: readonly { readonly to: string; readonly from: string }[],
  /** The types copied from; an ID names the one it belongs to. */
  sources: readonly string[],
  to: string,
  skip: ReadonlySet<string>,
): string | null {
  const seen = new Set<string>();
  for (const pair of copies) {
    if (seen.has(pair.to) || skip.has(pair.to))
      return `${holder(revision, to).label} has two values for one field.`;
    seen.add(pair.to);
    const problem = documentGenerationCopyProblem(
      revision,
      pair,
      holder(revision, ownerOf(revision, pair.from, sources)),
      holder(revision, to),
      skip,
    );
    if (problem) return problem;
  }
  const left = documentGenerationUnfilled(
    revision,
    holder(revision, to),
    new Set([...seen, ...skip]),
  );
  const field = rows(revision, 'fields').find(
    (f) => f.fieldId === left.fields[0],
  );
  if (field)
    return `${holder(revision, to).label} needs its ${String(field.label)}, and nothing fills it.`;
  const link = relationOf(revision, left.links[0] ?? '');
  return link
    ? `${holder(revision, to).label} needs its link to ${holder(revision, target(link.targetEntity)).label}, and nothing fills it.`
    : null;
}

/**
 * MADE-UNIT-1: a record made of a finished piece carries that piece's number.
 * Where a unit of its type moves stock when it is booked, it is the piece in
 * stock: the same item, the place it was put and the same number.
 */
function pieceProblem(
  revision: VersionedNormalizedApplicationPackage,
  piece: FinishedPiece,
  opens: OpenedRecordDefinition,
): string | null {
  const label = holder(revision, opens.entityId).label;
  // Its own lines would keep it from being archived with the piece.
  if (opens.lines)
    return `A ${label} record made of a finished piece starts without lines.`;
  if (piece.number === null)
    return `These finished goods have no place for a serial number, so a piece cannot become a ${label} record of its own.`;
  const filled = (to: string, from: string | null) =>
    opens.header?.some((pair) => pair.to === to && pair.from === from) === true;
  if (!opens.header?.some((pair) => pair.from === piece.number))
    return `Say which field of ${label} the lot or serial number of the finished piece is copied into.`;
  const named = (id: string) =>
    String(
      rows(revision, 'fields').find((f) => f.fieldId === id)?.label ??
        `link to ${holder(revision, target(relationOf(revision, id)?.targetEntity)).label}`,
    );
  for (const operation of rows(revision, 'operations')) {
    const block = operation.documentPosting as Json | undefined;
    if (
      !active(operation) ||
      block?.custody === undefined ||
      (block.header as Json).entity !== opens.entityId
    )
      continue;
    const roles = block.roles as Record<string, string>;
    const wrong = (
      [
        [roles.item, piece.item, 'the item'],
        [roles.location, piece.place, 'the stock location'],
        [roles.trackingNumber, piece.number, 'the lot or serial number'],
      ] as const
    ).find(([to, from]) => to !== undefined && !filled(to, from));
    if (wrong)
      return `Stock moves when a ${label} record is booked, so its ${named(wrong[0]!)} is ${wrong[2]} of the finished line. Copy that into it.`;
  }
  return null;
}

/** MADE-UNIT-1: the day of a date-time of the finish, on the company's own
 * calendar, copied into a date of the new record. */
export function copiesDay(
  revision: unknown,
  pair: { readonly to: string; readonly from: string },
  sources: readonly string[],
  to: string,
): boolean {
  const kind = (id: string, owners: readonly string[]) => {
    const field = rows(revision, 'fields').find(
      (f) => f.fieldId === id && active(f) && owners.includes(target(f.entity)),
    );
    return (field?.fieldType as Json | undefined)?.kind;
  };
  return (
    kind(pair.from, sources) === 'dateTimeFieldType' &&
    kind(pair.to, [to]) === 'dateFieldType'
  );
}

/** Why one declaration cannot be run whole, in a sentence, or null. */
export function openedRecordProblem(
  revision: VersionedNormalizedApplicationPackage,
  operation: Json,
  /** What something else fills: it is neither copied nor missing. */
  filled: ReadonlySet<string> = new Set(),
): string | null {
  const opens = opensOf(operation);
  if (!opens) return null;
  const step = openingStep(revision, operation);
  if (!step)
    return 'Only a move a person confirms, without an approval or values of its own, the Confirm, Return or Exchange of a booked unit, or finished goods that go into stock can open another record.';
  const created = rows(revision, 'entities').find(
    (e) => e.entityId === opens.entityId,
  );
  const owned = (entityId: string) =>
    rows(revision, 'entities').find((e) => e.entityId === entityId)
      ?.companyOwnership === 'entityOwned';
  const create = rows(revision, 'operations').find(
    (op) =>
      active(op) &&
      (op.effect as Json | undefined)?.kind === 'createRecordEffect' &&
      target((op.effect as Json).entity) === opens.entityId,
  );
  const isLine = rows(revision, 'relations').some(
    (r) =>
      active(r) &&
      r.ownership === 'parentScopedChild' &&
      target(r.sourceEntity) === opens.entityId,
  );
  if (
    !active(created) ||
    !/:entity\.custom_/u.test(opens.entityId) ||
    opens.entityId === step.record ||
    opens.entityId === step.booked ||
    (step.piece &&
      (opens.entityId === step.piece.madeOn ||
        isPostedPaper(revision, opens.entityId))) ||
    isLine ||
    !create ||
    !owned(opens.entityId) ||
    !owned(step.record)
  )
    return 'The record opened is of another record type you built, in the same company, that people can add records of.';
  const links = new Set<string>();
  for (const link of opens.links) {
    const relation = relationOf(revision, link.relationId);
    const to = link.to === 'record' ? step.record : step.booked;
    if (
      !relation ||
      relation.cardinality !== 'manyToOne' ||
      target(relation.sourceEntity) !== opens.entityId ||
      to === null ||
      target(relation.targetEntity) !== to ||
      links.has(link.relationId)
    )
      return `${String(created.label)} is linked to the record of the step, or to what was booked, by a link of its own.`;
    links.add(link.relationId);
  }
  if (!opens.links.some((link) => link.to === 'record'))
    return `${String(created.label)} links to the record that opened it.`;
  const sources = openingSources(step);
  const days = (opens.header ?? []).filter(
    (pair) => step.piece && copiesDay(revision, pair, sources, opens.entityId),
  );
  const dated = new Set(days.map((pair) => pair.to));
  const header = copiesProblem(
    revision,
    (opens.header ?? []).filter((pair) => !days.includes(pair)),
    sources,
    opens.entityId,
    new Set([...links, ...dated, ...filled]),
  );
  if (dated.size !== days.length)
    return `${String(created.label)} has two values for one field.`;
  if (header) return header;
  const piece = step.piece && pieceProblem(revision, step.piece, opens);
  if (piece) return piece;
  if (opens.lines) {
    const { of, through, toRelationId, fromRelationId, map, where } =
      opens.lines;
    const start = of === 'record' ? step.record : step.booked;
    let parent = start;
    if (through) {
      const relation = relationOf(revision, through);
      parent =
        relation?.cardinality === 'manyToOne' &&
        target(relation.sourceEntity) === start
          ? target(relation.targetEntity)
          : null;
    }
    const from = parent && lineTableOf(revision, fromRelationId, parent);
    const to = lineTableOf(revision, toRelationId, opens.entityId);
    if (!from || !to)
      return 'The lines come from a line table of the record of the step, of what was booked, or of a record one of them links to.';
    const lines = copiesProblem(
      revision,
      map,
      [from],
      to,
      // The new lines are numbered as they are made.
      new Set([toRelationId, docgenLineNumberFieldId(to)]),
    );
    if (lines) return lines;
    const chosen =
      where &&
      lineAnswersOf(revision, parent!)
        .find((table) => table.relationId === fromRelationId)
        ?.choices.find((choice) => choice.fieldId === where.fieldId);
    if (
      where &&
      !where.values.every((value) =>
        chosen?.options.some((option) => option.id === value),
      )
    )
      return 'Lines are chosen by the values of a choice on them.';
  }
  const possible = new Set(
    firstMovesOf(revision, opens.entityId).map((move) => move.operationId),
  );
  if (
    opens.moves &&
    (!opens.moves.every((move) => possible.has(move)) ||
      new Set(opens.moves).size !== opens.moves.length)
  )
    return `${String(created.label)} makes a move of its own out of its first stage, one a person confirms, that asks for nothing, opens nothing and makes no draft.`;
  return null;
}

/**
 * DELIVER-UNIT-1: why this action cannot also do a Return that opens a record,
 * or null. Each such Return opens one record, for a person who confirms the
 * whole: no draft beside it, no record of the action's own, and no approval,
 * whose decider is told nothing of a record.
 */
export function linkedOpeningProblem(
  revision: MergedDesign,
  transition: unknown,
): string | null {
  const steps = stepsOfMove(revision, transition);
  const opens = (operationId: unknown) =>
    rows(revision, 'operations').some(
      (op) => active(op) && op.operationId === operationId && opensOf(op),
    );
  const move = rows(revision, 'operations').find(
    (op) =>
      active(op) &&
      target((op.effect as Json | undefined)?.transition) ===
        (transition as Json).transitionId,
  );
  if (steps.some(isEngineStep)) return LIST_AND_OPENED_RECORD;
  if ((transition as Json).approval)
    return 'An action that needs an approval cannot also do a step that opens a record: whoever approves would not read of it. Take the approval off, or do the step on its own record.';
  if (opens(move?.operationId))
    return 'An action that opens a record of its own cannot also do a step that opens another. Take one of the two off, or do it from another action.';
  return null;
}

/** The first declaration that cannot be run, or a step that would skip one. */
export function openedRecordsProblem(
  revision: VersionedNormalizedApplicationPackage,
): { readonly subject: string; readonly rule: string } | null {
  const opening = new Set<string>();
  for (const operation of rows(revision, 'operations')) {
    if (!opensOf(operation)) continue;
    const subject = String(operation.operationId);
    const problem = openedRecordProblem(revision, operation);
    if (problem) return { subject, rule: problem };
    if (hasEngineStep(revision, operation))
      return { subject, rule: LIST_AND_OPENED_RECORD };
    // OPENED-FILLS-1: bookings confirmed as one set do not press each Confirm.
    if (
      rows(revision, 'operations').some(
        (one) =>
          active(one) &&
          (
            ((one.booking as Json | undefined)?.memberOperations ??
              []) as readonly unknown[]
          ).includes(subject),
      )
    )
      return { subject, rule: SET_AND_OPENED_RECORD };
    opening.add(subject);
  }
  if (!opening.size) return null;
  // A linked step and a customer's decision make a move without its
  // confirmation, so what it opens would be left out without a word.
  const design = mergedSteps(revision);
  for (const machine of rows(design, 'stateMachines').filter(active))
    for (const transition of rows(machine, 'transitions'))
      for (const linked of stepsOfMove(design, transition))
        if (opening.has(String(linked.operationId))) {
          // DELIVER-UNIT-1: the Return of a booked unit opens its record in the
          // same confirmation; a move of the linked record still cannot.
          const rule =
            linked.operationKind !== undefined
              ? 'A linked step cannot do a step that opens another record.'
              : linkedOpeningProblem(design, transition);
          if (rule) return { subject: String(transition.transitionId), rule };
        }
  for (const link of rows(revision, 'customerLinks')) {
    const purpose = link.purpose as Json | undefined;
    for (const decided of [
      purpose?.approveOperationId,
      purpose?.declineOperationId,
    ])
      if (opening.has(String(decided)))
        return {
          subject: String(decided),
          rule: 'A move a customer decides cannot open another record.',
        };
  }
  return null;
}
