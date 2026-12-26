import { z } from 'zod';

import {
  docgenLineNumberFieldId,
  documentGenerationCopyProblem,
  documentGenerationUnfilled,
} from '../../canonical-model/src/document-generation.js';
import { lineAnswersOf } from '../../canonical-model/src/move-condition.js';
import {
  copiesDay,
  confirmedUnitBooking,
  firstMovesOf,
  hasEngineStep,
  isPostedPaper,
  LIST_AND_OPENED_RECORD,
  openingStep,
  openingSources,
  opensOf,
  type FinishedPiece,
  type OpenedRecordDefinition,
} from '../../canonical-model/src/opened-record.js';
import { blockedStatesOf } from '../../canonical-model/src/record-hold.js';
import type { VersionedNormalizedApplicationPackage } from '../../canonical-model/src/schemas.js';
import { isTenantId } from './apply/shared.js';
import { stagesInWords } from './guard-move.js';
import { relationLabels } from './relation-labels.js';

/**
 * GREEN-TAG-1: the catalog and the one draft function behind `addLinkedStep`
 * with `opens`, for the Customize form and the assistant alike: a confirmed
 * step of a record type also opens one record of another type you built that
 * links to it. The offers list only what the compiler's own rule
 * (`openedRecordProblem`) can admit, and that rule decides every draft.
 */
type Row = Record<string, unknown>;
type Definition = VersionedNormalizedApplicationPackage;
const rows = (source: unknown, key: string): Row[] => {
  const value = (source as Row | null)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
const active = (row: Row | undefined): row is Row =>
  row !== undefined && row.lifecycle !== 'retired';
const targetOf = (value: unknown) =>
  String((value as Row | undefined)?.targetId ?? '');

interface Named {
  readonly id: string;
  readonly label: string;
}
/** One field or link of the new record, and what can be copied into it. */
export interface OpenedRecordFill extends Named {
  readonly required: boolean;
  readonly from: readonly Named[];
  /** MADE-UNIT-1: where this type's own stock setting names the piece. */
  readonly suggested?: string;
}
export interface OpenedRecordLines {
  /** `<of> <through or -> <their link> <the new lines' link>`: one choice. */
  readonly key: string;
  readonly of: 'record' | 'booked';
  readonly through?: string;
  readonly fromRelationId: string;
  readonly toRelationId: string;
  readonly fromLabel: string;
  readonly toLabel: string;
  readonly fills: readonly OpenedRecordFill[];
  /** Choices on the lines copied: only lines with these answers. */
  readonly choices: readonly (Named & { readonly options: readonly Named[] })[];
}
export interface OpenedRecordTarget {
  /** The step's own operation. */
  readonly operation: string;
  readonly entityId: string;
  readonly label: string;
  readonly action: string;
  readonly booked: Named | null;
  /** The record type opened. */
  readonly opens: Named;
  readonly links: readonly Named[];
  readonly bookedLinks: readonly Named[];
  readonly header: readonly OpenedRecordFill[];
  readonly lines: readonly OpenedRecordLines[];
  readonly moves: readonly Named[];
  /** STEPS-1: the action makes a draft or uses the clock; it opens nothing. */
  readonly engineStep?: true;
  /** MADE-UNIT-1: one record of each finished piece that has a number. */
  readonly piece?: true;
  /** OPENED-FILLS-1: it confirms a booking: `booked` is booked, not back. */
  readonly confirms?: true;
}
/** A step that opens a record today, which the owner may take off. */
export interface OpenedRecordRemoval {
  readonly operation: string;
  readonly entityId: string;
  readonly label: string;
  readonly action: string;
  readonly opensLabel: string;
}

const stepLabel = (revision: unknown, operation: Row): string => {
  const transition = rows(revision, 'stateMachines')
    .flatMap((m) => rows(m, 'transitions'))
    .find(
      (t) =>
        t.transitionId ===
        targetOf((operation.effect as Row | undefined)?.transition),
    );
  return String(transition?.label ?? operation.label ?? operation.operationId);
};

export function openedRecordTargets(
  source: unknown,
  /** EXCHANGE-ASKS-1: other steps than those of the design, as they would be. */
  steps: readonly Row[] = rows(source, 'operations'),
): OpenedRecordTarget[] {
  const revision = source as Definition;
  const entities = new Map(
    rows(source, 'entities').map((e) => [String(e.entityId), e]),
  );
  const named = (id: string): Named => ({
    id,
    label: String(entities.get(id)?.label ?? id),
  });
  const holder = (entityId: string) => ({
    entityId,
    label: named(entityId).label,
  });
  const relationLabel = relationLabels(source);
  const relations = rows(source, 'relations').filter(active);
  const fields = rows(source, 'fields').filter(active);
  const links = (from: string, to: string) =>
    relations
      .filter(
        (r) =>
          r.ownership === 'reference' &&
          r.cardinality === 'manyToOne' &&
          targetOf(r.sourceEntity) === from &&
          targetOf(r.targetEntity) === to,
      )
      .map((r) => ({
        id: String(r.relationId),
        label: relationLabel(String(r.relationId)),
      }));
  const lineTables = (parent: string) =>
    relations.filter(
      (r) =>
        r.ownership === 'parentScopedChild' &&
        targetOf(r.targetEntity) === parent,
    );
  /** What may be copied into each field and link of `to`. */
  const fills = (
    froms: readonly string[],
    to: string,
    skip: ReadonlySet<string>,
    /** MADE-UNIT-1: a date may take the day of a date-time. */
    days = false,
  ): OpenedRecordFill[] => {
    const parts = (entityId: string) => [
      ...fields
        .filter((f) => targetOf(f.entity) === entityId)
        .map((f) => ({
          id: String(f.fieldId),
          label: String(f.label),
          kind: String((f.fieldType as Row).kind),
        })),
      ...relations
        .filter(
          (r) =>
            targetOf(r.sourceEntity) === entityId &&
            r.ownership === 'reference',
        )
        .map((r) => ({
          id: String(r.relationId),
          label: relationLabel(String(r.relationId)),
          kind: targetOf(r.targetEntity),
        })),
    ];
    const needed = documentGenerationUnfilled(revision, holder(to), skip);
    const required = new Set([...needed.fields, ...needed.links]);
    // A second source (what came back) says whose field it is.
    const sources = froms.flatMap((entityId, index) =>
      parts(entityId).map((part) => ({
        ...part,
        entityId,
        label: index
          ? `${part.label} of the ${named(entityId).label}`
          : part.label,
      })),
    );
    return parts(to)
      .filter((part) => !skip.has(part.id))
      .map((part) => ({
        id: part.id,
        label: part.label,
        required: required.has(part.id),
        from: sources
          .filter(
            (one) =>
              (days &&
                copiesDay(
                  source,
                  { from: one.id, to: part.id },
                  [one.entityId],
                  to,
                )) ||
              (one.kind === part.kind &&
                documentGenerationCopyProblem(
                  revision,
                  { from: one.id, to: part.id },
                  holder(one.entityId),
                  holder(to),
                  skip,
                ) === null),
          )
          .map(({ id, label }) => ({ id, label })),
      }))
      .filter((part) => part.required || part.from.length);
  };
  /** What a booked unit of this type names in stock, and the finished line's
   * own answer to it. */
  const pieceOf = (entityId: string, piece: FinishedPiece) => {
    const block = rows(source, 'operations')
      .filter(active)
      .map((op) => op.documentPosting as Row | undefined)
      .find(
        (one) =>
          one?.custody !== undefined && (one.header as Row).entity === entityId,
      );
    const roles = (block?.roles ?? {}) as Record<string, string | undefined>;
    return new Map(
      (
        [
          [roles.item, piece.item],
          [roles.location, piece.place],
          [roles.trackingNumber, piece.number],
        ] as const
      ).flatMap(([to, from]) => (to && from ? [[to, from] as const] : [])),
    );
  };
  // A set confirms its members itself: what each opens would be left out.
  const inSet = new Set(
    rows(source, 'operations')
      .filter(active)
      .flatMap(
        (one) =>
          ((one.booking as Row | undefined)?.memberOperations ??
            []) as readonly unknown[],
      ),
  );
  return steps
    .flatMap((operation): OpenedRecordTarget[] => {
      if (opensOf(operation)) return [];
      const step = openingStep(source, operation);
      if (!step || !isTenantId(step.record) || inSet.has(operation.operationId))
        return [];
      return [...entities.keys()].flatMap((entityId): OpenedRecordTarget[] => {
        if (!isTenantId(entityId) || !active(entities.get(entityId))) return [];
        const back = links(entityId, step.record);
        if (
          !back.length ||
          entityId === step.record ||
          entityId === step.booked ||
          (step.piece &&
            (entityId === step.piece.madeOn ||
              isPostedPaper(source, entityId))) ||
          relations.some(
            (r) =>
              r.ownership === 'parentScopedChild' &&
              targetOf(r.sourceEntity) === entityId,
          )
        )
          return [];
        const bookedLinks = step.booked ? links(entityId, step.booked) : [];
        const own = new Set([...back, ...bookedLinks].map((l) => l.id));
        const starts = [
          { of: 'record' as const, entity: step.record },
          ...(step.booked
            ? [{ of: 'booked' as const, entity: step.booked }]
            : []),
        ];
        const holders = starts.flatMap(({ of, entity }) => [
          { of, through: undefined, entity, label: named(entity).label },
          ...relations
            .filter(
              (r) =>
                r.ownership === 'reference' &&
                r.cardinality === 'manyToOne' &&
                targetOf(r.sourceEntity) === entity &&
                isTenantId(targetOf(r.targetEntity)),
            )
            .map((r) => ({
              of,
              through: String(r.relationId),
              entity: targetOf(r.targetEntity),
              label: `${relationLabel(String(r.relationId))} of the ${named(entity).label}`,
            })),
        ]);
        const lines = (step.piece ? [] : holders).flatMap((holder) =>
          lineTables(holder.entity).flatMap((from) =>
            lineTables(entityId).map((to): OpenedRecordLines => {
              const fromId = targetOf(from.sourceEntity);
              const toId = targetOf(to.sourceEntity);
              return {
                key: [
                  holder.of,
                  holder.through ?? '-',
                  String(from.relationId),
                  String(to.relationId),
                ].join(' '),
                of: holder.of,
                ...(holder.through ? { through: holder.through } : {}),
                fromRelationId: String(from.relationId),
                toRelationId: String(to.relationId),
                fromLabel: `${named(fromId).label} of the ${holder.label}`,
                toLabel: named(toId).label,
                fills: fills(
                  [fromId],
                  toId,
                  new Set([
                    String(to.relationId),
                    docgenLineNumberFieldId(toId),
                  ]),
                ),
                choices: (
                  lineAnswersOf(source, holder.entity).find(
                    (one) => one.relationId === from.relationId,
                  )?.choices ?? []
                ).map((choice) => ({
                  id: choice.fieldId,
                  label: choice.label,
                  options: choice.options,
                })),
              };
            }),
          ),
        );
        return [
          {
            operation: String(operation.operationId),
            entityId: step.record,
            label: named(step.record).label,
            action: stepLabel(source, operation),
            booked: step.booked ? named(step.booked) : null,
            opens: named(entityId),
            links: back,
            bookedLinks,
            header: fills(
              openingSources(step),
              entityId,
              own,
              step.piece !== undefined,
            ).map((fill) => {
              const suggested =
                step.piece && pieceOf(entityId, step.piece).get(fill.id);
              return fill.from.some((one) => one.id === suggested)
                ? { ...fill, suggested: suggested! }
                : fill;
            }),
            ...(step.piece ? { piece: true as const } : {}),
            // A table whose needed columns nothing can fill is no offer.
            lines: lines.filter(
              (table) =>
                table.fills.some((fill) => fill.from.length) &&
                table.fills.every(
                  (fill) => !fill.required || fill.from.length > 0,
                ),
            ),
            ...(hasEngineStep(source, operation)
              ? { engineStep: true as const }
              : {}),
            ...(confirmedUnitBooking(source, operation)
              ? { confirms: true as const }
              : {}),
            moves: firstMovesOf(source, entityId).map((move) => ({
              id: move.operationId,
              label: move.label,
            })),
          },
        ];
      });
    })
    .sort(
      (a, b) =>
        a.label.localeCompare(b.label) ||
        a.action.localeCompare(b.action) ||
        a.opens.label.localeCompare(b.opens.label),
    );
}

export function openedRecordRemovals(source: unknown): OpenedRecordRemoval[] {
  return rows(source, 'operations').flatMap((operation) => {
    const opens = opensOf(operation);
    const step = opens && openingStep(source, operation);
    const label = (id: string) =>
      String(
        rows(source, 'entities').find((e) => e.entityId === id)?.label ?? id,
      );
    return opens && step
      ? [
          {
            operation: String(operation.operationId),
            entityId: step.record,
            label: label(step.record),
            action: stepLabel(source, operation),
            opensLabel: label(opens.entityId),
          },
        ]
      : [];
  });
}

const id = z.string().min(1).max(180);
const copies = z.array(z.strictObject({ to: id, from: id })).max(24);
/** The drafted choice: every ID is one the catalog listed. */
export const OpenedRecordDraft = z.strictObject({
  /** The record type opened. */
  record: id,
  /** Its link to the record of the step, */
  link: id,
  /** and, for a Return, to what was booked. */
  bookedLink: id.optional(),
  copies: copies.optional(),
  /** A listed line table (`key`), its copies and, by a choice, which lines. */
  lines: z
    .strictObject({
      key: z.string().min(1).max(740),
      copies,
      only: z
        .strictObject({ field: id, answers: z.array(id).min(1).max(12) })
        .optional(),
    })
    .optional(),
  /** Its first moves, in the order they are tried. */
  moves: z.array(id).max(4).optional(),
});
export type OpenedRecordDraft = z.infer<typeof OpenedRecordDraft>;

/** The `addLinkedStep` member for a listed choice; anything else is refused
 * here, and what is listed is decided once more by the compiler's rule. */
export function draftOpenedRecord(
  targets: readonly OpenedRecordTarget[],
  operation: string,
  input: unknown,
): {
  readonly kind: 'addLinkedStep';
  readonly entity: string;
  readonly action: string;
  readonly operation: string;
  readonly opens: OpenedRecordDefinition;
} {
  const choice = OpenedRecordDraft.parse(input);
  const target = targets.find(
    (t) => t.operation === operation && t.opens.id === choice.record,
  );
  if (!target)
    throw new Error(
      'Choose a listed step, and a listed record type it can open.',
    );
  if (target.engineStep) throw new Error(LIST_AND_OPENED_RECORD);
  const listed = (
    fills: readonly OpenedRecordFill[],
    given: readonly { to: string; from: string }[],
  ) => {
    for (const pair of given)
      if (
        !fills.some(
          (fill) =>
            fill.id === pair.to &&
            fill.from.some((from) => from.id === pair.from),
        )
      )
        throw new Error('Copy only from a listed field into a listed field.');
    const missing = fills.find(
      (fill) => fill.required && !given.some((pair) => pair.to === fill.id),
    );
    if (missing)
      throw new Error(
        `Choose what is copied into ${missing.label}: it is required on ${target.opens.label}.`,
      );
    return given.map(({ to, from }) => ({ to, from }));
  };
  if (!target.links.some((link) => link.id === choice.link))
    throw new Error(
      `Choose the link of ${target.opens.label} to ${target.label}.`,
    );
  if (
    choice.bookedLink &&
    !target.bookedLinks.some((link) => link.id === choice.bookedLink)
  )
    throw new Error(`Choose a listed link to what was booked.`);
  const table =
    choice.lines && target.lines.find((one) => one.key === choice.lines!.key);
  if (choice.lines && !table) throw new Error('Choose a listed line table.');
  const only = choice.lines?.only;
  const answers = only && table?.choices.find((c) => c.id === only.field);
  if (
    only &&
    !only.answers.every((value) => answers?.options.some((o) => o.id === value))
  )
    throw new Error('Choose lines by the listed answers of a listed choice.');
  for (const move of choice.moves ?? [])
    if (!target.moves.some((one) => one.id === move))
      throw new Error(
        `Choose among the first moves of ${target.opens.label}: ${target.moves.map((m) => m.label).join(', ') || 'it has none'}.`,
      );
  const header = listed(target.header, choice.copies ?? []);
  return {
    kind: 'addLinkedStep',
    entity: target.entityId,
    action: target.action,
    operation: target.operation,
    opens: {
      entityId: target.opens.id,
      links: [
        { relationId: choice.link, to: 'record' },
        ...(choice.bookedLink
          ? [{ relationId: choice.bookedLink, to: 'booked' as const }]
          : []),
      ],
      ...(header.length ? { header } : {}),
      ...(table
        ? {
            lines: {
              toRelationId: table.toRelationId,
              fromRelationId: table.fromRelationId,
              of: table.of,
              ...(table.through ? { through: table.through } : {}),
              map: listed(table.fills, choice.lines!.copies),
              ...(only
                ? { where: { fieldId: only.field, values: [...only.answers] } }
                : {}),
            },
          }
        : {}),
      ...(choice.moves?.length ? { moves: [...choice.moves] } : {}),
    },
  };
}

/** The member that takes a listed opened record off its step. */
export function draftOpenedRecordRemoval(
  removals: readonly OpenedRecordRemoval[],
  operation: string,
): {
  readonly kind: 'addLinkedStep';
  readonly entity: string;
  readonly action: string;
  readonly operation: string;
  readonly remove: true;
} {
  const found = removals.find((r) => r.operation === operation);
  if (!found)
    throw new Error('Choose a listed step that opens a record today.');
  return {
    kind: 'addLinkedStep',
    entity: found.entityId,
    action: found.action,
    operation: found.operation,
    remove: true,
  };
}

/** A type with a stage in which it cannot be booked. */
const stopsBookings = (source: unknown, entityId: string): boolean =>
  rows(source, 'stateMachines').some(
    (machine) =>
      active(machine) &&
      targetOf(machine.entity) === entityId &&
      blockedStatesOf(
        rows(source, 'operations'),
        entityId,
        String(
          (machine.stateField as Row | undefined)?.fieldId ??
            String(machine.machineId).replace(':', ':derived_state_field.'),
        ),
      ).size > 0,
  );

const isExchange = (operation: Row): boolean =>
  (operation.booking as Row | undefined)?.operation === 'swap';

/** OPENED-FILLS-1: what a record opened by a Confirm does not follow. */
function afterConfirm(
  source: unknown,
  operation: Row,
  opens: OpenedRecordDefinition,
  label: (entityId: string) => string,
): string {
  const booking = operation.booking as Row;
  const booked = label(String(booking.resourceEntity));
  const exchange = rows(source, 'operations').find(
    (op) =>
      active(op) &&
      isExchange(op) &&
      (op.booking as Row).slotId === booking.slotId,
  );
  const opened = label(opens.entityId);
  return `The ${opened} record stays as it is when the booking is cancelled later${exchange ? `, and when ${stepLabel(source, exchange)} puts another ${booked} in its place: before the hand-over that opens no ${opened} record for the other one` : ''}.`;
}

/** OPENED-FILLS-1: a move knows nothing of what its record books, so a link
 * to that stays empty; which action would fill it. */
function staysEmpty(
  source: unknown,
  record: string,
  opens: OpenedRecordDefinition,
  opened: string,
): string[] {
  const filled = new Set([
    ...opens.links.map((link) => link.relationId),
    ...(opens.header ?? []).map((pair) => pair.to),
  ]);
  const relationLabel = relationLabels(source);
  return rows(source, 'operations').flatMap((operation) => {
    const unit = active(operation) && confirmedUnitBooking(source, operation);
    if (!unit || unit.owner !== record) return [];
    return rows(source, 'relations')
      .filter(
        (r) =>
          active(r) &&
          r.ownership === 'reference' &&
          targetOf(r.sourceEntity) === opens.entityId &&
          targetOf(r.targetEntity) === unit.booked &&
          !filled.has(String(r.relationId)),
      )
      .map(
        (r) =>
          `The ${relationLabel(String(r.relationId))} of the ${opened} record stays empty: this action does not know what is booked. Opened by ${stepLabel(source, operation)} instead, it names what was booked.`,
      );
  });
}

/** The sentence the form, the assistant and the approver read. */
export function openedRecordSentence(source: unknown, operation: Row): string {
  const opens = opensOf(operation);
  const step = openingStep(source, operation);
  if (!opens || !step) return '';
  const label = (entityId: string) =>
    String(
      rows(source, 'entities').find((e) => e.entityId === entityId)?.label ??
        entityId,
    );
  const relationLabel = relationLabels(source);
  const partLabel = (partId: string) =>
    String(
      rows(source, 'fields').find((f) => f.fieldId === partId)?.label ??
        relationLabel(partId),
    );
  const opened = label(opens.entityId);
  const exchange = isExchange(operation);
  const confirms = confirmedUnitBooking(source, operation) !== null;
  // An exchange brings one back too, and opens nothing unless it is told to.
  const other =
    step.booked && !exchange && !confirms
      ? rows(source, 'operations').find(
          (op) =>
            active(op) &&
            isExchange(op) &&
            (op.booking as Row).slotId === (operation.booking as Row).slotId,
        )
      : undefined;
  // What the record of a move has, the opened one takes over (record-holds.ts).
  const taken = step.booked
    ? []
    : (opens.header ?? []).flatMap((pair) => {
        const held = targetOf(
          rows(source, 'relations').find((r) => r.relationId === pair.from)
            ?.targetEntity,
        );
        return stopsBookings(source, held) ? [label(held)] : [];
      });
  const lines = opens.lines;
  const from =
    lines &&
    rows(source, 'relations').find(
      (r) => r.relationId === lines.fromRelationId,
    );
  const holder = lines
    ? lines.through
      ? `the ${relationLabel(lines.through)} of the ${label(lines.of === 'record' ? step.record : step.booked!)}`
      : `the ${label(lines.of === 'record' ? step.record : step.booked!)}`
    : '';
  const chosen =
    lines?.where &&
    lineAnswersOf(source, targetOf(from?.targetEntity))
      .find((table) => table.relationId === lines.fromRelationId)
      ?.choices.find((choice) => choice.fieldId === lines.where!.fieldId);
  const answers = lines?.where?.values.map(
    (value) => chosen?.options.find((o) => o.id === value)?.label ?? value,
  );
  const moves = (opens.moves ?? []).map(
    (move) =>
      firstMovesOf(source, opens.entityId).find((m) => m.operationId === move)
        ?.label ?? move,
  );
  const linesOf = (label: string) => `the lines of ${label}`;
  const partFrom = (partId: string, to: string) => {
    const owner = targetOf(
      (rows(source, 'fields').find((f) => f.fieldId === partId) ??
        rows(source, 'relations').find((r) => r.relationId === partId))?.[
        rows(source, 'fields').some((f) => f.fieldId === partId)
          ? 'entity'
          : 'sourceEntity'
      ],
    );
    const of =
      owner === step.piece?.line
        ? linesOf(label(step.record))
        : owner === step.piece?.madeOn
          ? `the ${label(owner)}`
          : null;
    const day = copiesDay(
      source,
      { from: partId, to },
      openingSources(step),
      opens.entityId,
    );
    return `${day ? 'the day of ' : ''}${partLabel(partId)}${of ? ` of ${of}` : ''}`;
  };
  if (step.piece)
    return [
      `When a person confirms ${stepLabel(source, operation)} on a ${label(step.record)}, the same confirmation also makes one ${opened} record of the finished piece, linked to it. That is for an item followed by unit, where each piece has a serial number; other goods go into stock without one.`,
      `Copied onto it: ${(opens.header ?? []).map((pair) => `${partFrom(pair.from, pair.to)} into ${partLabel(pair.to)}`).join(', ')}. Whoever may open the ${opened} record reads them there.`,
      ...(moves.length
        ? [
            `It then makes its own move ${stagesInWords(moves)}${moves.length > 1 ? ', the first that is possible' : ''}.`,
          ]
        : []),
      `When those goods are taken out of stock again, the record is archived with them. While it is booked or another record names it, they stay in stock.`,
      `If the ${opened} record cannot be made whole, nothing goes into stock. The person needs their own permission for every part: to add ${opened} records, and to archive them when the goods are taken out again. Nothing is posted for the record.`,
    ].join(' ');
  return [
    `When a person confirms ${stepLabel(source, operation)} on a ${label(step.record)}${exchange ? `, and the ${label(step.booked!)} booked so far was handed over` : ''}, the same confirmation also opens one ${opened} record linked to it${opens.links.some((l) => l.to === 'booked') ? ` and to the ${label(step.booked!)} that ${confirms ? 'is booked' : 'came back'}` : ''}.`,
    ...(opens.header?.length
      ? [
          `Copied onto it: ${opens.header.map((pair) => partLabel(pair.from)).join(', ')}.`,
        ]
      : []),
    ...taken.map(
      (held) =>
        `While that ${held} cannot be booked, the ${opened} record has it from then on instead of the ${label(step.record)}, until it is cancelled, archived or in a stage from which no action leads on. A last stage with an action such as “Reopen” keeps it until the record is archived.`,
    ),
    ...(confirms ? [afterConfirm(source, operation, opens, label)] : []),
    ...(step.booked ? [] : staysEmpty(source, step.record, opens, opened)),
    ...(step.booked && !confirms && !opens.moves?.length
      ? [
          `The ${opened} record does not have the ${label(step.booked)} that came back until an action of the ${opened} record takes it: until then, unless another record has it, its own actions can make it bookable while the ${opened} record is open.`,
        ]
      : []),
    ...(lines
      ? [
          `It gets the lines of ${label(targetOf(from?.sourceEntity))} on ${holder}${chosen && answers ? ` whose ${chosen.label} is ${stagesInWords(answers)}` : ''}. Whoever may open the ${opened} record reads them there, also without a right to read where they come from.`,
        ]
      : []),
    ...(moves.length
      ? [
          `It then makes its own move ${stagesInWords(moves)}${moves.length > 1 ? ', the first that is possible' : ''}.`,
        ]
      : []),
    ...(other && opensOf(other)?.entityId !== opens.entityId
      ? [
          `${stepLabel(source, other)} brings one back too and opens no ${opened} record: say so for that action as well if it should.`,
        ]
      : []),
    `If the ${opened} record cannot be opened whole, ${stepLabel(source, operation)} is refused and nothing changes. The person needs their own permission for every part.`,
  ].join(' ');
}

export const openedRecordRemovalSentence = (r: OpenedRecordRemoval): string =>
  `${r.action} on a ${r.label} no longer opens a ${r.opensLabel} record. Records already opened stay.`;

/** What a change says about steps that open a record (render.ts). */
export function openedRecordLines(from: unknown, to: unknown): string[] {
  const before = new Map(
    rows(from, 'operations').map((op) => [
      String(op.operationId),
      JSON.stringify(opensOf(op)),
    ]),
  );
  const added = rows(to, 'operations').flatMap((op) =>
    opensOf(op) &&
    before.get(String(op.operationId)) !== JSON.stringify(opensOf(op))
      ? [openedRecordSentence(to, op)]
      : [],
  );
  const stays = new Set(openedRecordRemovals(to).map((r) => r.operation));
  return [
    ...added,
    ...openedRecordRemovals(from)
      .filter((r) => !stays.has(r.operation))
      .map(openedRecordRemovalSentence),
  ];
}
