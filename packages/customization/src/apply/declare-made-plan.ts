import {
  BUYING_ORDER_LIST,
  buyingOrdersOf,
} from '../../../canonical-model/src/buying-orders.js';
import { itemFlowsOf } from '../../../canonical-model/src/item-flow.js';
import {
  madePlanDeclared,
  madePlanOf,
  makingLists,
  type MadePlanDeclaration,
} from '../../../canonical-model/src/made-plan.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { relationLabels } from '../relation-labels.js';
import { type BuyingOrderChoice, writable } from './declare-buying-orders.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  refusal,
} from './shared.js';

/**
 * MADE-PLAN-1: one key on the Buying worklist, `madePlan`: which record type an
 * owner built makes things, so that what open orders still need can be worked
 * out through the parts lists and drafted. It adds no action and no permission:
 * a draft is made with the right to create that record type and its lines.
 */
export interface MadePlanHost {
  readonly entityId: string;
  readonly label: string;
  /** The plan makes this record type already. */
  readonly planning: boolean;
  readonly items: readonly BuyingOrderChoice[];
  readonly quantities: readonly BuyingOrderChoice[];
  readonly dues: readonly BuyingOrderChoice[];
  /** Days of the orders whose lines are promised. */
  readonly days: readonly BuyingOrderChoice[];
}

type Row = Readonly<Json>;
const target = (value: unknown) =>
  String((value as { targetId?: unknown } | undefined)?.targetId);
const rows = (def: Row, key: string) =>
  ((def[key] ?? []) as readonly Row[]).filter((r) => r.lifecycle !== 'retired');
const kindOf = (field: Row) => String((field.fieldType as Row).kind);
const fieldOf = (entityId: string, local: string) =>
  `${entityId.replace(':entity.', ':field.')}_${local}`;
const single = (r: Row) =>
  r.cardinality === 'manyToOne' && r.ownership === 'reference';
const choice = (f: Row, more = ''): BuyingOrderChoice => ({
  value: String(f.fieldId),
  label: `${String(f.label)}${more}`,
});

/** Each demand flow with its record type and its line table. */
const demands = (def: Row) =>
  itemFlowsOf(def).flatMap((flow) => {
    const parent = rows(def, 'relations').find(
      (r) => r.relationId === flow.parentRelationId,
    );
    const entity = rows(def, 'entities').find(
      (e) => e.entityId === target(parent?.targetEntity),
    );
    return flow.direction === 'demand' && parent && entity
      ? [
          {
            flow,
            entityId: String(entity.entityId),
            label: String(entity.label),
            lineEntityId: target(parent.sourceEntity),
          },
        ]
      : [];
  });

/** Record types whose parts are promised and that can say what they make. */
export function madePlanHosts(def: Row): MadePlanHost[] {
  if (!buyingOrdersOf(def) || !makingLists(def).length) return [];
  const labels = relationLabels(def);
  const planning = madePlanOf(def)?.flow.figureId;
  const all = demands(def);
  const dates = (id: string, more: string) =>
    writable(def, id)
      .filter((f) => kindOf(f) === 'dateFieldType')
      .map((f) => choice(f, more));
  return all.flatMap(({ flow, entityId, label }) =>
    isTenantId(entityId)
      ? [
          {
            entityId,
            label,
            planning: flow.figureId === planning,
            items: rows(def, 'relations')
              .filter(
                (r) =>
                  target(r.sourceEntity) === entityId &&
                  single(r) &&
                  target(r.targetEntity) ===
                    `${entityId.split(':')[0]!}:entity.item`,
              )
              .map((r) => ({
                value: String(r.relationId),
                label: labels(String(r.relationId)),
              })),
            quantities: writable(def, entityId)
              .filter((f) =>
                ['exactDecimalFieldType', 'integerFieldType'].includes(
                  kindOf(f),
                ),
              )
              .map((f) => choice(f)),
            dues: dates(entityId, ''),
            days: all
              .filter((d) => d.entityId !== entityId)
              .flatMap((d) => [
                ...dates(d.entityId, ` of ${d.label}`),
                ...dates(d.lineEntityId, ` on each line of ${d.label}`),
              ]),
          },
        ]
      : [],
  );
}

const fail = (sentence: string) =>
  refusal('CUSTOMIZE_MADE_PLAN_INVALID', sentence);

export function applyMadePlan(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareMadePlan' }>,
): Outcome | null {
  if (!buyingOrdersOf(authored))
    return fail(
      'First choose which orders the Buying worklist makes: the plan drafts what must be bought as those.',
    );
  if (!makingLists(authored).length)
    return fail(
      'First make a parts list that links to the item it makes, and whose lines name an item and a quantity.',
    );
  const hosts = madePlanHosts(authored);
  const host = hosts.find((h) => h.entityId === patch.entity);
  if (!host)
    return fail(
      `Choose a record type you built whose lines count as promised on the Buying worklist (${patch.entity}).`,
    );
  const surfaces = list(authored, 'surfaces');
  const write = (plan: MadePlanDeclaration | undefined) => {
    authored.surfaces = surfaces.map((surface) => {
      if (!String(surface.surfaceId).endsWith(`:surface.${BUYING_ORDER_LIST}`))
        return surface;
      const next = { ...(surface.list as Json) };
      delete next.madePlan;
      return { ...surface, list: { ...next, ...(plan && { madePlan: plan }) } };
    });
    return null;
  };
  if (patch.planning === 'no')
    return host.planning
      ? write(undefined)
      : fail(
          `The plan does not make ${host.label}, so there is nothing to take off.`,
        );
  const other = hosts.find((h) => h.planning);
  if (other && other.entityId !== host.entityId)
    return fail(
      `The plan makes ${other.label} already. Take that off first: with two kinds one item could be made twice.`,
    );
  const among = (
    choices: readonly BuyingOrderChoice[],
    value: string | undefined,
  ) => value === undefined || choices.some((c) => c.value === value);
  if (patch.makes === undefined || !among(host.items, patch.makes))
    return fail(`Choose the link of ${host.label} to the item it makes.`);
  if (patch.quantity === undefined || !among(host.quantities, patch.quantity))
    return fail(`Choose the number of ${host.label} that says how many.`);
  if (!among(host.dues, patch.due))
    return fail(
      `Choose a date of ${host.label} for when it is to be ready, or none.`,
    );
  if (!among(host.days, patch.neededOn))
    return fail(
      'Choose a date of the orders whose lines are promised for when they are needed, or none.',
    );

  const { flow, entityId, lineEntityId } = demands(authored).find(
    (d) => d.entityId === host.entityId,
  )!;
  const header = writable(authored, entityId);
  const line = writable(authored, lineEntityId);
  const own = (fields: readonly Row[], id: string, kind: string) =>
    fields.some((f) => f.fieldId === id && kindOf(f) === kind) ? id : undefined;
  const text = 'textFieldType';
  const name = own(header, fieldOf(entityId, 'name'), text);
  const lineNumber = own(
    line,
    fieldOf(lineEntityId, 'line_number'),
    'integerFieldType',
  );
  if (!name || !lineNumber)
    return fail(
      `${host.label} needs a name, and its lines a number, to be made from the plan.`,
    );
  const links = rows(authored, 'relations').filter((r) =>
    [entityId, lineEntityId].includes(target(r.sourceEntity)),
  );
  /** The one link of the record to such a type; with two, nobody guesses. */
  const only = (matches: (id: string) => boolean) => {
    const found = links.filter(
      (r) =>
        target(r.sourceEntity) === entityId &&
        single(r) &&
        matches(target(r.targetEntity)),
    );
    return found.length === 1 ? String(found[0]!.relationId) : undefined;
  };
  const place = only(
    (id) => id === `${entityId.split(':')[0]!}:entity.location`,
  );
  const partsList = only((id) =>
    makingLists(authored).some(({ binding }) => binding.entity === id),
  );
  const description = own(line, fieldOf(lineEntityId, 'description'), text);
  const unit = own(line, fieldOf(lineEntityId, 'unit'), text);
  // Said by the lifecycle itself, never worked out from its shape.
  const starts = target(
    rows(authored, 'stateMachines').find((m) => target(m.entity) === entityId)
      ?.initialState,
  );
  const plan: MadePlanDeclaration = {
    figure: flow.figureId,
    makes: patch.makes,
    quantity: patch.quantity,
    name,
    ...(patch.due && { due: patch.due }),
    ...(place && { place }),
    ...(partsList && { partsList }),
    lineNumber,
    ...(description && { description }),
    ...(unit && { unit }),
    ...(flow.states.includes(starts) ? {} : { draft: starts }),
    ...(patch.neededOn && { neededOn: patch.neededOn }),
  };
  // What must be filled and nobody would fill: said now, not at each press.
  const filled = new Set<string>([
    ...Object.values(plan),
    flow.quantityFieldId,
    flow.itemRelationId,
    flow.parentRelationId,
    flow.stateFieldId,
  ]);
  const empty = [
    ...[...header, ...line]
      .filter(
        (f) => f.presence === 'required' && !filled.has(String(f.fieldId)),
      )
      .map((f) => String(f.label)),
    ...links
      .filter((r) => r.required === true && !filled.has(String(r.relationId)))
      .map((r) => relationLabels(authored)(String(r.relationId))),
  ];
  if (empty.length)
    return fail(
      `${host.label} cannot be made from the plan: ${empty.map((label) => `“${label}”`).join(', ')} must be filled in and nothing in the plan gives it. Make it optional first.`,
    );
  if (JSON.stringify(madePlanDeclared(authored)) === JSON.stringify(plan))
    return fail(`The plan makes ${host.label} in this way already.`);
  return write(plan);
}

/** What the approver reads when it is added, changed or taken off. */
export function madePlanSentences(from: Row, to: Row): string[] {
  const before = madePlanOf(from);
  const after = madePlanOf(to);
  if (JSON.stringify(before) === JSON.stringify(after)) return [];
  const labelOf = (def: Row) =>
    madePlanHosts(def).find((h) => h.planning)?.label ?? 'records';
  if (!after)
    return [
      `The design no longer has a plan for made parts, so a list over it shows no rows. The drafts of “${labelOf(from)}” it made stay.`,
    ];
  const field = (id: string | undefined) =>
    String(rows(to, 'fields').find((f) => f.fieldId === id)?.label);
  const label = labelOf(to);
  const orders = demands(to)
    .map((d) => `“${d.label}”`)
    .join(', ');
  return [
    `Customize then offers the list “Plan for made parts” with the button “Make the drafts”, under “New list: What open orders need, made and bought”: what is promised on ${orders} and on open sales orders is opened into parts, through every level of the parts lists, less what is on hand, on the way and on drafts at each level.`,
    `A person ticks rows, reads the drafts and confirms: one “${label}” for each item to make, with its parts as lines, and one order for each supplier for what is bought. All of them are made or none. They stay drafts: nothing is started, sent, received or posted.`,
    `“${relationLabels(to)(after.makes)}” is what it makes and “${field(after.quantity)}” how many.${after.due ? ` “${field(after.due)}” is filled with the day it is needed.` : ''} ${
      after.neededOn
        ? `The day an order needs its goods is “${field(after.neededOn)}”; the latest day to order or start is that day less the lead time of each item on the way down.`
        : 'No day of an order is named, so the plan says no latest day to order or start.'
    }`,
    `It needs the right to create “${label}” and its lines, which some roles have already. No permission is added. Hours are not planned.`,
  ];
}
