import { mustBeGiven } from '../../canonical-model/src/older-may-lack.js';
import { z } from 'zod';

import {
  PART_RETURNS_SENTENCE,
  lineStockApprovalGate,
  lineStockCancellingMoves,
  lineStockEndingMoves,
} from '../../canonical-model/src/line-stock.js';
import {
  LINE_STOCK_SENTENCES,
  declareLineStock,
  hasPartReturns,
  heldLinesLabel,
  recordedLineStock,
} from './apply/line-stock.js';
import { PUT_BACK_ACCOUNTS_CAUTION } from './existing-record-cautions.js';
import { isLineEntity } from './apply/editor.js';
import { isTenantId, namespaceOf } from './apply/shared.js';
import { takesAtCost } from './line-stock.js';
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
  /**
   * Another lines table of this record type that already holds stock: these
   * lines can take stock but not hold it (review round 5, ruling 1).
   */
  readonly heldLines?: string;
  readonly items: readonly LineStockChoice[];
  readonly quantities: readonly LineStockChoice[];
  readonly units: readonly LineStockChoice[];
  readonly locations: readonly (LineStockChoice & {
    readonly on: 'line' | 'header';
  })[];
  /** INVENTORY-FOR-CUSTOM-APPS-1: withCost only when the cost reads exist. */
  readonly costings: readonly ('quantityOnly' | 'withCost')[];
  /**
   * CUSTOM-RESERVATION-SOURCE-1: the record's moves, for "Hold stock when".
   * A move back to the start (`toStart`) cannot hold. APPROVAL-COMPOSES-1
   * (review round 4, rule A): a move that ends the record (`ends`: into a
   * state no move leaves) must be declared as a release (rule B(iii)); the
   * form pre-ticks it and every move back to the start as a suggestion, but
   * only what the owner submits is stored.
   */
  readonly moves: readonly (LineStockChoice & {
    readonly toStart: boolean;
    readonly ends: boolean;
    /** APPROVAL-COMPOSES-1: the move runs only after the approval. */
    readonly approved: boolean;
    /**
     * MOVE-KIND-1: the owner declared that the move cancels the record. It
     * always releases the hold (apply adds it to the releases) and cannot
     * hold.
     */
    readonly cancels: boolean;
  })[];
  /** APPROVAL-COMPOSES-1: the record's lifecycle has an approval. */
  readonly approval: boolean;
  /**
   * APPROVAL-COMPOSES-1: the record's lifecycle states, for "Take only
   * while the record is". `approved` names a state that every way in from
   * the starting state reaches through a move that needs an approval
   * (`lineStockApprovalGate`, the same fact compile re-checks).
   */
  readonly states: readonly (LineStockChoice & {
    readonly approved: boolean;
  })[];
  /** COST-OBJECT-SOURCES-1: the record type is a cost object, so a take
   * with cost can record its cost of sales on the record. */
  readonly recordsCost: boolean;
  /** COST-OBJECT-SOURCES-2 (review L5): these lines already take stock with
   * cost; the only choice left is to add the record's cost link. Every other
   * choice lists exactly what was recorded. */
  /**
   * STOCK-DIMENSIONS-1: optional decimal and text fields on the lines a
   * person may enter a quantity and its unit in; the conversion then writes
   * the chosen quantity and unit in the item's own stock unit.
   */
  readonly enteredQuantities: readonly LineStockChoice[];
  readonly enteredUnits: readonly LineStockChoice[];
  /** RETURN-PART-2: or that part of a slip can come back; what else was
   * recorded is repeated from `recorded`. */
  readonly adds?: 'costObjectLink' | 'partReturns';
  readonly recorded?: {
    readonly limitPerSlip?: string;
    readonly costObjectLink?: 'record';
  };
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
  costing: z.enum(['quantityOnly', 'withCost']).optional(),
  /** Hold stock for open lines on these listed moves; release on the others named. */
  hold: z
    .strictObject({
      on: z.array(id).min(1).max(64),
      releaseOn: z.array(id).max(64).optional(),
    })
    .optional(),
  /** Take only while the record is in one of these listed states. */
  takeIn: z.array(id).min(1).max(12).optional(),
  /**
   * With an approval on the lifecycle: the listed take steps (`take`) and
   * hold moves (`hold`) the owner explicitly lets run before the approval.
   */
  beforeApproval: z
    .strictObject({
      take: z.array(id).max(12).optional(),
      hold: z.array(id).max(64).optional(),
    })
    .optional(),
  costObjectLink: z.literal('record').optional(),
  /** STOCK-DIMENSIONS-1: listed fields the person enters in; needs unit. */
  enteredUnits: z.strictObject({ quantity: id, unit: id }).optional(),
  /** RETURN-PART-2: a person says how many of each line come back. */
  partReturns: z.literal(true).optional(),
});

/** CUSTOMIZE-OPEN-1: `only` works out one record type's targets, no other's. */
export function lineStockTargets(
  source: unknown,
  only?: string,
): LineStockTarget[] {
  // One answer for the whole source, however many types ask.
  let valued: boolean | undefined;
  const canValue = () => (valued ??= takesAtCost(source));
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
  const fieldLabel = (fieldId: string) =>
    String(fields.find((f) => f.fieldId === fieldId)?.label ?? fieldId);
  /** What can still be added to lines that already take stock, one by one. */
  const additions = (lines: string, recordType: string): LineStockTarget[] => {
    const recorded = recordedLineStock(source as never, lines);
    if (!recorded) return [];
    const host = (recorded.take.lineStock as Row).host as Row;
    const binding = recorded.issue.documentPosting as Row;
    const location = host.location as Row;
    const valued = binding.costing === 'movingAverage';
    const relation = String(location.relation);
    const repeated = {
      recordType,
      label: label(recordType),
      lines,
      linesLabel: label(lineEntityOfRelation(lines)),
      items: [{ id: String(host.item), label: linkLabel(String(host.item)) }],
      quantities: [
        { id: String(host.quantity), label: fieldLabel(String(host.quantity)) },
      ],
      units:
        host.unit === undefined
          ? []
          : [{ id: String(host.unit), label: fieldLabel(String(host.unit)) }],
      locations: [
        {
          id: relation,
          label: linkLabel(relation),
          on: location.on === 'line' ? ('line' as const) : ('header' as const),
        },
      ],
      costings: [valued ? ('withCost' as const) : ('quantityOnly' as const)],
      moves: [],
      approval: false,
      states: [],
      recordsCost: valued,
      enteredQuantities: [],
      enteredUnits: [],
    };
    return [
      ...(valued &&
      binding.costObjectLink === undefined &&
      host.limitPerSlip === undefined &&
      rows(source, 'costObjects').some((c) => c.entityId === recordType)
        ? [{ ...repeated, adds: 'costObjectLink' as const }]
        : []),
      ...(hasPartReturns(source as Row, recorded)
        ? []
        : [
            {
              ...repeated,
              adds: 'partReturns' as const,
              recorded: {
                ...(host.limitPerSlip !== undefined && {
                  limitPerSlip: String(host.limitPerSlip),
                }),
                ...(binding.costObjectLink !== undefined && {
                  costObjectLink: 'record' as const,
                }),
              },
            },
          ]),
    ];
  };
  const targets: LineStockTarget[] = [];
  for (const parent of relations) {
    if (parent.ownership !== 'parentScopedChild') continue;
    const recordType = String(targetOf(parent.targetEntity));
    if (only !== undefined && recordType !== only) continue;
    const lineEntityId = String(targetOf(parent.sourceEntity));
    const host = entities.get(recordType);
    if (
      !active(host) ||
      !isTenantId(recordType) ||
      host.companyOwnership !== 'entityOwned' ||
      isLineEntity(source as never, recordType) ||
      !active(entities.get(lineEntityId)) ||
      lineEntityOfRelation(String(parent.relationId)) !== lineEntityId
    )
      continue;
    // L8: these lines already take stock; review L5: unless they take it
    // with cost, without the link, on a record type that is a cost object.
    if (entities.has(deriveLineStockIds(lineEntityId).slipEntityId)) {
      targets.push(...additions(String(parent.relationId), recordType));
      continue;
    }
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
    const optional = (keep: (type: Row) => boolean) =>
      fields
        .filter(
          (f) =>
            targetOf(f.entity) === lineEntityId &&
            !mustBeGiven(f) &&
            keep((f.fieldType ?? {}) as Row),
        )
        .map((f) => ({ id: String(f.fieldId), label: String(f.label) }));
    const enteredQuantities = optional(
      (type) => type.kind === 'exactDecimalFieldType',
    );
    const enteredUnits = optional((type) => type.kind === 'textFieldType');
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
    const ending = lineStockEndingMoves(machine, rows(source, 'operations'));
    const cancelling = lineStockCancellingMoves(
      machine,
      rows(source, 'operations'),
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
                ends: ending.includes(String(o.operationId)),
                cancels: cancelling.includes(String(o.operationId)),
              },
            ]
          : [];
      });
    const gate = lineStockApprovalGate(
      rows(source, 'operations'),
      machine,
      undefined,
      moves.map((m) => m.id),
    );
    const states = rows(machine, 'states').map((st) => ({
      id: String(st.stateId),
      label: String(st.label ?? st.stateId),
      approved: gate.after.includes(String(st.stateId)),
    }));
    const heldLines = heldLinesLabel(
      source as Row,
      recordType,
      String(parent.relationId),
    );
    const target: LineStockTarget = {
      recordType,
      label: label(recordType),
      lines: String(parent.relationId),
      linesLabel: label(lineEntityId),
      ...(heldLines !== undefined && { heldLines }),
      items,
      quantities,
      units,
      locations,
      costings: canValue() ? ['quantityOnly', 'withCost'] : ['quantityOnly'],
      moves: moves.map((m) => ({
        ...m,
        approved: gate.approval && !gate.holdMoves.includes(m.id),
      })),
      approval: gate.approval,
      states,
      recordsCost: rows(source, 'costObjects').some(
        (c) => c.entityId === recordType,
      ),
      enteredQuantities,
      enteredUnits,
    };
    // The record-level rules: apply must accept the first choice.
    const trial = lineStockMember(target, {
      kind: 'declareLineStock',
      lineTable: target.lines,
      item: items[0]!.id,
      quantity: quantities[0]!.id,
      location: { on: locations[0]!.on, link: locations[0]!.id },
      // With an approval, Take needs steps: every step, those reachable
      // before the approval named as such (apply accepts exactly that).
      ...(gate.approval && {
        takeIn: states.map((st) => st.id),
        beforeApproval: {
          take: states.filter((st) => !st.approved).map((st) => st.id),
        },
      }),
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
    ...(choice.beforeApproval !== undefined && {
      beforeApproval: {
        ...(choice.beforeApproval.take !== undefined && {
          take: [...choice.beforeApproval.take],
        }),
        ...(choice.beforeApproval.hold !== undefined && {
          hold: [...choice.beforeApproval.hold],
        }),
      },
    }),
    costing: choice.costing ?? 'quantityOnly',
    ...(choice.costObjectLink !== undefined && {
      costObjectLink: choice.costObjectLink,
    }),
    ...(choice.enteredUnits !== undefined && {
      enteredUnits: {
        quantity: choice.enteredUnits.quantity,
        unit: choice.enteredUnits.unit,
      },
    }),
    ...target.recorded,
    ...(choice.partReturns !== undefined && {
      partReturns: choice.partReturns,
    }),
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
  // Lines that already take stock may offer two additions: one at a time.
  const adds = choice.partReturns ? 'partReturns' : 'costObjectLink';
  const listing = targets.filter((t) => t.lines === choice.lineTable);
  const target =
    listing.find((t) => t.adds === undefined || t.adds === adds) ?? listing[0];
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
  if (
    target.adds === 'partReturns' &&
    (choice.partReturns !== true ||
      choice.costing !== target.costings[0] ||
      choice.unit !== target.units[0]?.id ||
      choice.noun !== undefined ||
      choice.hold !== undefined ||
      choice.takeIn !== undefined ||
      choice.beforeApproval !== undefined ||
      choice.costObjectLink !== undefined)
  )
    throw new Error(
      `${target.label} ${target.linesLabel} already take stock; this change only lets part of a slip come back. Leave every other choice as listed.`,
    );
  if (
    target.adds === 'costObjectLink' &&
    (choice.costObjectLink !== 'record' ||
      choice.costing !== 'withCost' ||
      choice.partReturns !== undefined ||
      choice.unit !== target.units[0]?.id ||
      // Review C2: an edit adds the link only; a hold, a take step or an
      // approval exception asked for with it is refused, never dropped.
      choice.hold !== undefined ||
      choice.takeIn !== undefined ||
      choice.beforeApproval !== undefined)
  )
    throw new Error(
      `${target.label} ${target.linesLabel} already take stock with cost; the only change left is to record part costs on each ${target.label}.`,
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
  if (choice.costing !== undefined && !target.costings.includes(choice.costing))
    throw new Error(
      'Record cost only after stock costing is set up; choose quantity only.',
    );
  if (choice.hold !== undefined) {
    if (target.heldLines !== undefined)
      throw new Error(
        LINE_STOCK_SENTENCES.secondHold(
          target.label,
          target.heldLines,
          target.linesLabel,
        ),
      );
    const holding = target.moves.filter(
      (m) => !m.toStart && !m.ends && !m.cancels,
    );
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
  if (target.approval && choice.takeIn === undefined)
    throw new Error(
      `${target.label}'s lifecycle has an approval. Choose when the button can take stock: ${target.states.map((c) => c.label).join(', ')}.`,
    );
  const early = choice.beforeApproval;
  if (
    early !== undefined &&
    !(early.take ?? []).every((st) => (choice.takeIn ?? []).includes(st))
  )
    throw new Error(
      'Allow Take before the approval only at steps where Take works.',
    );
  // Review round 4 item 3: only a named hold exemption needs a hold.
  if (
    early !== undefined &&
    (early.hold ?? []).length > 0 &&
    (choice.hold === undefined ||
      !(early.hold ?? []).every((m) => target.moves.some((c) => c.id === m)))
  )
    throw new Error(
      'Allow a hold before the approval only on moves that hold stock.',
    );
  if (
    choice.costObjectLink !== undefined &&
    (!target.recordsCost || choice.costing !== 'withCost')
  )
    throw new Error(
      `Record part costs on each ${target.label} only when it is a cost object and stock is taken with cost.`,
    );
  if (
    choice.enteredUnits !== undefined &&
    (choice.unit === undefined ||
      !listed(target.enteredQuantities, choice.enteredUnits.quantity) ||
      !listed(target.enteredUnits, choice.enteredUnits.unit))
  )
    throw new Error(
      `To enter another unit, choose the unit field the conversion fills and listed optional fields on ${target.linesLabel} for what the person enters.`,
    );
  return lineStockMember(target, choice);
}

/**
 * The sentence for chosen take states (APPROVAL-COMPOSES-1). With an
 * approval on the lifecycle it says, from the same fact compile re-checks,
 * either that nothing is taken or held before the approval, or in plain
 * words at which step stock can be taken (or on which move held) before it.
 */
export function lineStockTakeInSentence(
  target: LineStockTarget,
  takeIn: readonly string[],
  holdOn: readonly string[] = [],
  /**
   * The moves the owner let hold before the approval (`beforeApproval.hold`;
   * apply accepts exactly the ones that do, a Resubmit that holds again
   * included).
   */
  holdBefore: readonly string[] = [],
): string {
  const chosen = target.states.filter((st) => takeIn.includes(st.id));
  const steps = chosen.length === 1 ? 'that step' : 'those steps';
  const base = `Take and Put back work only while the ${target.label} is ${chosen.map((st) => st.label).join(' or ')}, and the record cannot leave ${steps} while a slip waits.${holdOn.length ? ` Every way into ${steps} passes a move that holds after the last move that releases.` : ''}`;
  if (!target.approval) return base;
  const earlyTake = chosen.filter((st) => !st.approved);
  const earlyHold = target.moves.filter(
    (m) => (holdOn.includes(m.id) || holdBefore.includes(m.id)) && !m.approved,
  );
  const covers =
    ' The approval covers the record as it was when approved: its lines can still change after it, and Take takes the lines as they are then.';
  if (!earlyTake.length && !earlyHold.length)
    return `${base} Each of ${steps} is reached only through the approval, so nothing is taken${holdOn.length ? ' or held' : ''} before the approval.${covers}`;
  return `${base}${earlyTake.map((st) => ` Stock can be taken before approval on step ${st.label}.`).join('')}${earlyHold.map((m) => ` Stock can be held before approval on move ${m.label}.`).join('')}${covers}`;
}

/** The sentence the form shows for a target. */
export function lineStockSentence(
  target: LineStockTarget,
  costing: 'quantityOnly' | 'withCost' = 'quantityOnly',
  recordsCost = false,
  entered = false,
  partReturns = false,
): string {
  if (target.adds === 'partReturns')
    return `${target.label} ${target.linesLabel} already take stock, and a slip comes back whole. With this change part of a slip can come back. ${PART_RETURNS_SENTENCE} Slips already confirmed can come back in part too; what is back already stays back.${target.costings[0] === 'withCost' ? ` ${PUT_BACK_ACCOUNTS_CAUTION}` : ''}`;
  if (target.adds === 'costObjectLink')
    return `${target.label} ${target.linesLabel} already take stock at moving average cost. When stock accounting is on, each slip confirmed from now on also records its cost of sales on its ${target.label}, so the parts count in its profit; a put back reverses it on the same ${target.label}. Slips already confirmed keep the posting they had.`;
  return `Each ${target.linesLabel} line of a ${target.label} that names an Item can take up to that many from stock when a person presses Take, and puts back what is returned. A person confirms every slip.${costing === 'withCost' ? ` Each slip is charged to its ${target.label} at moving average cost.` : ''}${costing === 'withCost' && recordsCost ? ` When stock accounting is on, the cost of sales is recorded on the ${target.label} and counts in its profit; a put back reverses it on the same ${target.label}.` : ''}${entered ? " A person may enter the quantity in another unit; a Unit conversion turns it into the item's own stock unit exactly, or the line is refused." : ''}${partReturns ? ` ${PART_RETURNS_SENTENCE}` : ''}`;
}

/**
 * The sentence for a chosen hold (CUSTOM-RESERVATION-SOURCE-1). It lists
 * both declared lists by label (APPROVAL-COMPOSES-1 review round 4, rule A),
 * the moves declared as cancelling the record among the releases
 * (MOVE-KIND-1), and nothing else: no move holds or releases unless named
 * here, except a declined approval and the approved move after it (rule C).
 * MOVE-KIND-1: every sentence is what the runtime does.
 */
export function lineStockHoldSentence(
  target: LineStockTarget,
  hold: {
    readonly on: readonly string[];
    readonly releaseOn?: readonly string[] | undefined;
  },
  /** The chosen take steps; none means Take works at every step. */
  takeIn: readonly string[] = [],
): string {
  const label = (id: string) =>
    target.moves.find((m) => m.id === id)?.label ?? id;
  const cancelling = target.moves.filter((m) => m.cancels).map((m) => m.id);
  const releases = [
    ...(hold.releaseOn ?? []),
    ...cancelling.filter((m) => !(hold.releaseOn ?? []).includes(m)),
  ];
  const release = releases.map(label);
  // Rule B(i) covers the chosen take steps; with none, the card says so.
  const take = takeIn.length
    ? ''
    : ' Take works at every step, so it can also take stock before anything is held.';
  const cancels = cancelling.length
    ? ` ${cancelling.map(label).join(', ')} ${cancelling.length === 1 ? 'cancels' : 'cancel'} the record, so ${cancelling.length === 1 ? 'it releases' : 'each releases'} the stock even when a later move can reopen it.`
    : '';
  return `Stock for the open lines is held at ${hold.on.map(label).join(', ')}, and nobody else can use it. ${release.length ? `It is released at ${release.join(', ')}` : 'No move releases it'}, and a confirmed slip takes what it holds; until then the stock stays held.${cancels} No other move holds or releases it${target.approval ? ', except as a declined approval does below' : ''}; the record keeps its stock through any move not named here, even one whose name reads like a cancellation, until that move is marked as cancelling the record. A move that holds tops up only what is missing, and is refused in plain words when the stock is short. Lines added or raised while nothing is held are not held until the next move that holds. Something put back is held for the record again only while it is at a step it reaches holding on every way in, and only as much as its open lines still need.${take}${target.approval ? ' A declined approval releases this record’s hold only for a move on toward a step where Take works, and only while the record waits at a step before the approval; declining a move that releases the hold, such as one that cancels the record, keeps it. After such a decline, the next approved move holds again for that record only, and only if no other move has held or released since.' : ''}`;
}
