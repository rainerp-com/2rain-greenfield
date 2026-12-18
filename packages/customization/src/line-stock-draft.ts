import { z } from 'zod';

import { declareLineStock } from './apply/line-stock.js';
import { isLineEntity } from './apply/editor.js';
import { isTenantId, namespaceOf } from './apply/shared.js';
import { relationLabels } from './relation-labels.js';
import {
  DeclareLineStockSchema,
  deriveLineStockIds,
  lineEntityOfRelation,
  type DeclareLineStock,
} from './line-stock.js';

/**
 * CUSTOMIZE-FORMS-1: the catalog the Customize screen form and the AI
 * drafter share for "Lines take stock" (`declareLineStock`,
 * PARTS-FROM-STOCK §4.1 and §10 slice 5). One target per lines table of a
 * company-owned record type you built that has, on those lines, a link to an
 * Item and a number field, and a link to a Location on the lines or on the
 * record. Each choice is filtered by apply's own rule (L1-L5, L8, L15), and
 * the target as a whole is kept only when apply accepts its first choice, so
 * the record-level rules (L11, L13, the page's action room) hold too. Slice 1
 * takes stock with a button, quantity only; the draft writes those.
 */

type Row = Record<string, unknown>;
const rows = (source: unknown, key: string): Row[] => {
  const value = (source as Row | null)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
const targetOf = (value: unknown): string | undefined =>
  value && typeof value === 'object'
    ? ((value as Row).targetId as string | undefined)
    : undefined;
const active = (row: Row | undefined): row is Row =>
  row !== undefined && row.lifecycle !== 'retired';

export interface LineStockChoice {
  readonly id: string;
  readonly label: string;
}

export interface LineStockTarget {
  readonly recordType: string;
  readonly label: string;
  /** The lines table's parent relation. */
  readonly lines: string;
  readonly linesLabel: string;
  readonly items: readonly LineStockChoice[];
  readonly quantities: readonly LineStockChoice[];
  readonly units: readonly LineStockChoice[];
  readonly locations: readonly (LineStockChoice & {
    readonly on: 'line' | 'header';
  })[];
  /**
   * CUSTOM-RESERVATION-SOURCE-1: the record's moves, for "Hold stock when".
   * A move back to the start (`toStart`) always releases and cannot hold.
   */
  readonly moves: readonly (LineStockChoice & { readonly toStart: boolean })[];
  /**
   * APPROVAL-COMPOSES-1: the record's lifecycle states, for "Take only
   * while the record is". `approved` names a state entered only through a
   * move that needs an approval.
   */
  readonly states: readonly (LineStockChoice & {
    readonly approved: boolean;
  })[];
}

const id = z.string().min(1).max(180).meta({ description: 'ID' });

/** The drafted choice: every ID is one the catalog listed. */
export const LineStockDraft = z.strictObject({
  kind: z.literal('declareLineStock'),
  /** The lines table's parent relation, as listed (`lines` on the member). */
  lineTable: id,
  noun: z.string().trim().min(1).max(40).optional(),
  item: id,
  quantity: id,
  unit: id.optional(),
  location: z.strictObject({ on: z.enum(['line', 'header']), link: id }),
  /** Hold stock for open lines on these listed moves; release on the others named. */
  hold: z
    .strictObject({
      on: z.array(id).min(1).max(64),
      releaseOn: z.array(id).max(64).optional(),
    })
    .optional(),
  /** Take only while the record is in one of these listed states. */
  takeIn: z.array(id).min(1).max(12).optional(),
});

export function lineStockTargets(source: unknown): LineStockTarget[] {
  const namespace = namespaceOf(source as Row);
  const entities = new Map(
    rows(source, 'entities').map((e) => [String(e.entityId), e]),
  );
  const relations = rows(source, 'relations').filter(active);
  const fields = rows(source, 'fields').filter(active);
  const label = (entityId: string) =>
    String(entities.get(entityId)?.label ?? entityId);
  const linkLabel = relationLabels(source);
  const links = (sourceId: string, family: string) =>
    relations
      .filter(
        (r) =>
          r.ownership === 'reference' &&
          r.cardinality === 'manyToOne' &&
          targetOf(r.sourceEntity) === sourceId &&
          targetOf(r.targetEntity) === `${namespace}:entity.${family}`,
      )
      .map((r) => ({
        id: String(r.relationId),
        label: linkLabel(String(r.relationId)),
      }));
  const ofKind = (entityId: string, keep: (type: Row) => boolean) =>
    fields
      .filter(
        (f) =>
          targetOf(f.entity) === entityId && keep((f.fieldType ?? {}) as Row),
      )
      .map((f) => ({ id: String(f.fieldId), label: String(f.label) }));
  const targets: LineStockTarget[] = [];
  for (const parent of relations) {
    if (parent.ownership !== 'parentScopedChild') continue;
    const recordType = String(targetOf(parent.targetEntity));
    const lineEntityId = String(targetOf(parent.sourceEntity));
    const host = entities.get(recordType);
    if (
      !active(host) ||
      !isTenantId(recordType) ||
      host.companyOwnership !== 'entityOwned' ||
      isLineEntity(source as never, recordType) ||
      !active(entities.get(lineEntityId)) ||
      lineEntityOfRelation(String(parent.relationId)) !== lineEntityId ||
      // L8: these lines already take stock.
      entities.has(deriveLineStockIds(lineEntityId).slipEntityId)
    )
      continue;
    const items = links(lineEntityId, 'item');
    const quantities = ofKind(
      lineEntityId,
      (type) =>
        type.kind === 'integerFieldType' ||
        (type.kind === 'exactDecimalFieldType' && Number(type.scale) <= 9),
    );
    const units = ofKind(
      lineEntityId,
      (type) => type.kind === 'textFieldType' || type.kind === 'enumFieldType',
    );
    const locations = [
      ...links(lineEntityId, 'location').map((l) => ({
        ...l,
        on: 'line' as const,
      })),
      ...links(recordType, 'location').map((l) => ({
        ...l,
        on: 'header' as const,
      })),
    ];
    if (!items.length || !quantities.length || !locations.length) continue;
    const machine = rows(source, 'stateMachines').find(
      (m) => targetOf(m.entity) === recordType && active(m),
    );
    const into = new Map(
      rows(machine, 'transitions').map((t) => [
        String(t.transitionId),
        targetOf(t.toState),
      ]),
    );
    const moves = rows(source, 'operations')
      .filter(active)
      .flatMap((o) => {
        const effect = (o.effect ?? {}) as Row;
        const to = into.get(String(targetOf(effect.transition)));
        return effect.kind === 'transitionStateEffect' && to !== undefined
          ? [
              {
                id: String(o.operationId),
                label: String(o.label ?? o.operationId),
                toStart: to === targetOf(machine?.initialState),
              },
            ]
          : [];
      });
    const transitions = rows(machine, 'transitions');
    const states = rows(machine, 'states').map((st) => {
      const into = transitions.filter(
        (t) => targetOf(t.toState) === st.stateId,
      );
      return {
        id: String(st.stateId),
        label: String(st.label ?? st.stateId),
        approved:
          into.length > 0 && into.every((t) => t.approval !== undefined),
      };
    });
    const target: LineStockTarget = {
      recordType,
      label: label(recordType),
      lines: String(parent.relationId),
      linesLabel: label(lineEntityId),
      items,
      quantities,
      units,
      locations,
      moves,
      states,
    };
    // The record-level rules: apply must accept the first choice.
    const trial = lineStockMember(target, {
      kind: 'declareLineStock',
      lineTable: target.lines,
      item: items[0]!.id,
      quantity: quantities[0]!.id,
      location: { on: locations[0]!.on, link: locations[0]!.id },
    });
    if (
      declareLineStock(
        { ...(source as Row) },
        DeclareLineStockSchema.parse(trial),
        [],
      ) !== null
    )
      continue;
    targets.push(target);
  }
  return targets.sort((a, b) =>
    `${a.label} ${a.linesLabel}`.localeCompare(`${b.label} ${b.linesLabel}`),
  );
}

function lineStockMember(
  target: LineStockTarget,
  choice: z.infer<typeof LineStockDraft>,
): DeclareLineStock {
  return {
    kind: 'declareLineStock',
    schemaVersion: 'v6',
    recordType: target.recordType,
    lines: target.lines,
    ...(choice.noun !== undefined && { noun: choice.noun }),
    item: choice.item,
    quantity: choice.quantity,
    ...(choice.unit !== undefined && { unit: choice.unit }),
    location: { on: choice.location.on, link: choice.location.link },
    ...(choice.hold !== undefined && {
      hold: {
        on: [...choice.hold.on],
        ...(choice.hold.releaseOn !== undefined && {
          releaseOn: [...choice.hold.releaseOn],
        }),
      },
    }),
    take: {
      when: 'button',
      ...(choice.takeIn !== undefined && { inStates: [...choice.takeIn] }),
    },
    costing: 'quantityOnly',
  } as DeclareLineStock;
}

/**
 * The `declareLineStock` member for a listed choice. Slice 1 takes stock
 * with a person's button, quantity only. Anything not listed is refused
 * here, before apply.
 */
export function draftLineStock(
  targets: readonly LineStockTarget[],
  input: unknown,
): DeclareLineStock {
  const choice = LineStockDraft.parse(input);
  const target = targets.find((t) => t.lines === choice.lineTable);
  if (!target)
    throw new Error(
      'Choose listed lines of a record type you built, with a link to an Item and a number field.',
    );
  const listed = (choices: readonly LineStockChoice[], value: string) =>
    choices.some((c) => c.id === value);
  if (!listed(target.items, choice.item))
    throw new Error(
      `Choose the Item link on ${target.linesLabel}: ${target.items.map((c) => c.label).join(', ')}.`,
    );
  if (!listed(target.quantities, choice.quantity))
    throw new Error(
      `Choose a number field on ${target.linesLabel} for how many are used: ${target.quantities.map((c) => c.label).join(', ')}.`,
    );
  if (choice.unit !== undefined && !listed(target.units, choice.unit))
    throw new Error(
      `Choose a text or choice field on ${target.linesLabel} for the unit, or none.`,
    );
  if (
    !target.locations.some(
      (l) => l.on === choice.location.on && l.id === choice.location.link,
    )
  )
    throw new Error(
      `Choose where stock comes from: ${target.locations.map((l) => `${l.label} (on the ${l.on === 'line' ? 'lines' : 'record'})`).join(', ')}.`,
    );
  if (choice.hold !== undefined) {
    const holding = target.moves.filter((m) => !m.toStart);
    if (!choice.hold.on.every((m) => holding.some((c) => c.id === m)))
      throw new Error(
        holding.length
          ? `Choose when stock is held: ${holding.map((c) => c.label).join(', ')}.`
          : `${target.label} has no move that can hold stock.`,
      );
    if (
      !(choice.hold.releaseOn ?? []).every((m) =>
        target.moves.some((c) => c.id === m),
      )
    )
      throw new Error(
        `Choose when the hold is released: ${target.moves.map((c) => c.label).join(', ')}.`,
      );
  }
  if (
    choice.takeIn !== undefined &&
    !choice.takeIn.every((st) => target.states.some((c) => c.id === st))
  )
    throw new Error(
      target.states.length
        ? `Choose when the button can take stock: ${target.states.map((c) => c.label).join(', ')}.`
        : `${target.label} has no lifecycle to choose a step from.`,
    );
  return lineStockMember(target, choice);
}

/** The sentence for chosen take states (APPROVAL-COMPOSES-1). */
export function lineStockTakeInSentence(
  target: LineStockTarget,
  takeIn: readonly string[],
): string {
  const chosen = target.states.filter((st) => takeIn.includes(st.id));
  const approved = chosen.some((st) => st.approved);
  return `Take works only while the ${target.label} is ${chosen.map((st) => st.label).join(' or ')}, and the record cannot leave ${chosen.length === 1 ? 'that step' : 'those steps'} while a slip waits.${approved ? ' Reaching it needs an approval, so nothing is taken before the approval.' : ''}`;
}

/** The sentence the form shows for a target. */
export function lineStockSentence(target: LineStockTarget): string {
  return `Each ${target.linesLabel} line of a ${target.label} that names an Item takes that many from stock when a person presses Take, and puts back what is returned. A person confirms every slip.`;
}

/** The sentence for a chosen hold (CUSTOM-RESERVATION-SOURCE-1). */
export function lineStockHoldSentence(
  target: LineStockTarget,
  hold: {
    readonly on: readonly string[];
    readonly releaseOn?: readonly string[] | undefined;
  },
): string {
  const label = (id: string) =>
    target.moves.find((m) => m.id === id)?.label ?? id;
  const release = (hold.releaseOn ?? []).map(label);
  return `Stock for the open lines is held at ${hold.on.map(label).join(', ')}, and nobody else can use it. It is released on ${[...release, 'a move back to the start'].join(', ')}, and a slip takes what it holds.`;
}
