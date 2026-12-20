import { z } from 'zod';

import { declareLineStock, recordedLineStock } from './apply/line-stock.js';
import { isLineEntity } from './apply/editor.js';
import { isTenantId, namespaceOf } from './apply/shared.js';
import { hasStockCostInputs } from './line-stock.js';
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
  /** INVENTORY-FOR-CUSTOM-APPS-1: withCost only when the cost reads exist. */
  readonly costings: readonly ('quantityOnly' | 'withCost')[];
  /** COST-OBJECT-SOURCES-1: the record type is a cost object, so a take
   * with cost can record its cost of sales on the record. */
  readonly recordsCost: boolean;
  /** COST-OBJECT-SOURCES-2 (review L5): these lines already take stock with
   * cost; the only choice left is to add the record's cost link. Every other
   * choice lists exactly what was recorded. */
  readonly adds?: 'costObjectLink';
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
  costObjectLink: z.literal('record').optional(),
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
  const fieldLabel = (fieldId: string) =>
    String(fields.find((f) => f.fieldId === fieldId)?.label ?? fieldId);
  const linkTarget = (
    lines: string,
    recordType: string,
  ): LineStockTarget | undefined => {
    const recorded = recordedLineStock(source as never, lines);
    if (!recorded) return undefined;
    const host = (recorded.take.lineStock as Row).host as Row;
    const binding = recorded.issue.documentPosting as Row;
    const location = host.location as Row;
    if (
      binding.costing !== 'movingAverage' ||
      binding.costObjectLink !== undefined ||
      host.limitPerSlip !== undefined ||
      !rows(source, 'costObjects').some((c) => c.entityId === recordType)
    )
      return undefined;
    const relation = String(location.relation);
    return {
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
          on: location.on === 'line' ? 'line' : 'header',
        },
      ],
      costings: ['withCost'],
      recordsCost: true,
      adds: 'costObjectLink',
    };
  };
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
      lineEntityOfRelation(String(parent.relationId)) !== lineEntityId
    )
      continue;
    // L8: these lines already take stock; review L5: unless they take it
    // with cost, without the link, on a record type that is a cost object.
    if (entities.has(deriveLineStockIds(lineEntityId).slipEntityId)) {
      const edit = linkTarget(String(parent.relationId), recordType);
      if (edit) targets.push(edit);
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
    const target: LineStockTarget = {
      recordType,
      label: label(recordType),
      lines: String(parent.relationId),
      linesLabel: label(lineEntityId),
      items,
      quantities,
      units,
      locations,
      costings: hasStockCostInputs(source as never)
        ? ['quantityOnly', 'withCost']
        : ['quantityOnly'],
      recordsCost: rows(source, 'costObjects').some(
        (c) => c.entityId === recordType,
      ),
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
    take: { when: 'button' },
    costing: choice.costing ?? 'quantityOnly',
    ...(choice.costObjectLink !== undefined && {
      costObjectLink: choice.costObjectLink,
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
  if (
    target.adds === 'costObjectLink' &&
    (choice.costObjectLink !== 'record' ||
      choice.costing !== 'withCost' ||
      choice.unit !== target.units[0]?.id)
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
  if (
    choice.costObjectLink !== undefined &&
    (!target.recordsCost || choice.costing !== 'withCost')
  )
    throw new Error(
      `Record part costs on each ${target.label} only when it is a cost object and stock is taken with cost.`,
    );
  return lineStockMember(target, choice);
}

/** The sentence the form shows for a target. */
export function lineStockSentence(
  target: LineStockTarget,
  costing: 'quantityOnly' | 'withCost' = 'quantityOnly',
  recordsCost = false,
): string {
  if (target.adds === 'costObjectLink')
    return `${target.label} ${target.linesLabel} already take stock at moving average cost. When stock accounting is on, each slip confirmed from now on also records its cost of sales on its ${target.label}, so the parts count in its profit; a put back reverses it on the same ${target.label}. Slips already confirmed keep the posting they had.`;
  return `Each ${target.linesLabel} line of a ${target.label} that names an Item takes that many from stock when a person presses Take, and puts back what is returned. A person confirms every slip.${costing === 'withCost' ? ` Each slip is charged to its ${target.label} at moving average cost.` : ''}${costing === 'withCost' && recordsCost ? ` When stock accounting is on, the cost of sales is recorded on the ${target.label} and counts in its profit; a put back reverses it on the same ${target.label}.` : ''}`;
}
