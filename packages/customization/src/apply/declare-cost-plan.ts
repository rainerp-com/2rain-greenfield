import {
  lineStockBindings,
  type LineStockBinding,
} from '../../../canonical-model/src/line-stock.js';
import {
  classifyLinkDependents,
  LINK_DEPENDENT_REGISTRY,
  linkSetMayBeEmitted,
} from '../../../canonical-model/src/link-set-dependents.js';
import type { SingleCustomizationPatch } from '../patch.js';
import { collectCosts } from './ledger-cost-object.js';
import { relationLabels } from '../relation-labels.js';
import { copyEngineButtons } from './engine-buttons.js';
import {
  type Json,
  type Outcome,
  isTenantId,
  list,
  refusal,
} from './shared.js';

/**
 * MADE-PLAN-1, part 2: one key on the lines that take stock at cost,
 * `costPlan`: the stage in which the record counts as opened. The move into it
 * keeps what the lines were planned to cost. No action, permission or posting.
 */
export interface CostPlanHost {
  readonly entityId: string;
  readonly label: string;
  readonly operationId: string;
  /** The stage that opens it now; null while no plan is kept. */
  readonly opened: string | null;
  /** The record's own stage field. */
  readonly state: string;
  /** Every stage but the one a new record starts in. */
  readonly stages: readonly {
    readonly value: string;
    readonly label: string;
  }[];
  /** PARTS-BY-SECTION-1: the ways a line can say what its parts are for; none
   * once one was chosen. `chosen` is that one, in words. */
  readonly countsFor: readonly {
    readonly value: string;
    readonly label: string;
  }[];
  readonly chosen: string | null;
  /** The button that puts a saved line on another one, in words. */
  readonly moves: string | null;
  /** Every line must name one, and a required link is not changed on a saved
   * record; so there is no button. */
  readonly named: boolean;
}

type Row = Readonly<Json>;
const target = (value: unknown) =>
  String((value as { targetId?: unknown } | undefined)?.targetId);
const rows = (def: Row, key: string) =>
  ((def[key] ?? []) as readonly Row[]).filter((r) => r.lifecycle !== 'retired');

/**
 * PARTS-BY-SECTION-1: every link of the lines to a record of the same company
 * that belongs to this record, or to one this record belongs to, as
 * `link of the line, link of what it names, link of the record`. A design that
 * allows several is asked which; none is worked out for it.
 */
function waysToCount(def: Row, host: LineStockBinding['host']) {
  const links = rows(def, 'relations').filter(
    (r) => r.ownership === 'reference' && r.cardinality === 'manyToOne',
  );
  const from = (entityId: string) =>
    links.filter((r) => target(r.sourceEntity) === entityId);
  const words = relationLabels(def);
  const label = (entityId: string) =>
    String(
      rows(def, 'entities').find((e) => e.entityId === entityId)?.label ??
        entityId,
    );
  return from(host.lineEntity).flatMap((line) => {
    const named = target(line.targetEntity);
    const entity = rows(def, 'entities').find((e) => e.entityId === named);
    if (
      !isTenantId(named) ||
      named === host.entity ||
      entity?.companyOwnership !== 'entityOwned'
    )
      return [];
    const says = `“${words(String(line.relationId))}” of the line`;
    // SETS-1: another line of the same record, such as the one sold as a set.
    const above = rows(def, 'relations').find(
      (r) =>
        r.ownership === 'parentScopedChild' &&
        target(r.sourceEntity) === named &&
        target(r.targetEntity) === host.entity,
    );
    if (above)
      return [
        {
          value: `${String(line.relationId)} ${String(above.relationId)}`,
          label: `${says}, a line of the same one`,
        },
      ];
    return from(named).flatMap((part) => {
      const shared = target(part.targetEntity);
      const id = `${String(line.relationId)} ${String(part.relationId)}`;
      if (shared === host.entity)
        return [{ value: id, label: `${says}, a record of the same one` }];
      // Only a record the company built says that two belong together: a
      // customer, a place or an item that both name does not.
      if (!isTenantId(shared)) return [];
      return from(host.entity)
        .filter((above) => target(above.targetEntity) === shared)
        .map((above) => ({
          value: `${id} ${String(above.relationId)}`,
          label: `${says}, of the same ${label(shared)}`,
        }));
    });
  });
}

const requiredLink = (def: Row, relationId: string | undefined) =>
  rows(def, 'relations').some(
    (r) => r.relationId === relationId && r.required === true,
  );

/** Record types whose lines take stock and put its cost on the record. */
export function costPlanHosts(def: Row): CostPlanHost[] {
  const collects = new Set(
    ((def.costObjects ?? []) as readonly Row[]).map((c) => String(c.entityId)),
  );
  const seen = new Set<string>();
  return lineStockBindings(def).flatMap(({ operationId, binding }) => {
    const { host, slip } = binding;
    const issue = rows(def, 'operations').find(
      (o) => o.operationId === slip.issueOperation,
    )?.documentPosting as Row | undefined;
    const entity = rows(def, 'entities').find(
      (e) => e.entityId === host.entity,
    );
    const machine = rows(def, 'stateMachines').find(
      (m) => target(m.entity) === host.entity,
    );
    if (
      !entity ||
      !isTenantId(host.entity) ||
      !collects.has(host.entity) ||
      issue?.costObjectLink === undefined ||
      // One table of a record's lines is its plan.
      seen.has(host.entity)
    )
      return [];
    seen.add(host.entity);
    const initial = target(machine?.initialState);
    const ways = waysToCount(def, host);
    const { costFor } = host;
    const now =
      costFor &&
      [costFor.relation, costFor.part, costFor.host].filter(Boolean).join(' ');
    return [
      {
        entityId: host.entity,
        label: String(entity.label),
        operationId,
        opened: host.costPlan?.states[0] ?? null,
        state: String(machine?.machineId).replace(':', ':derived_state_field.'),
        stages: ((machine?.states ?? []) as readonly Row[])
          .filter((s) => s.stateId !== initial)
          .map((s) => ({ value: String(s.stateId), label: String(s.label) })),
        countsFor: costFor ? [] : ways,
        chosen: now
          ? (ways.find((way) => way.value === now)?.label ?? now)
          : null,
        moves:
          rows(def, 'operations')
            .find((o) => o.operationId === costFor?.setBy)
            ?.label?.toString() ?? null,
        named: requiredLink(def, costFor?.relation),
      },
    ];
  });
}

/**
 * LINK-SET-LATER, A9 lifted for this one link: the action that puts a saved
 * line on another record its parts are for. It asks for the right that edits
 * the line today and no other, and always for a person's yes. None where
 * something else in the design holds the link in place, nor for a link every
 * line must have: no action changes a required link (LINK-SET-LATER, S1).
 */
export function lineMover(
  def: Json,
  relation: string,
  lineEntity: string,
  label = `Change “${relationLabels(def)(relation)}”`,
  dependents = LINK_DEPENDENT_REGISTRY,
) {
  const edit = rows(def, 'operations').find(
    (o) =>
      (o.effect as Row).kind === 'updateRecordEffect' &&
      target((o.effect as Row).entity) === lineEntity,
  );
  const operationId = `${relation.replace(':relation.', ':operation.')}_set`;
  if (
    !edit ||
    requiredLink(def, relation) ||
    list(def, 'operations').some((o) => o.operationId === operationId) ||
    !linkSetMayBeEmitted(classifyLinkDependents(def, relation, dependents))
  )
    return null;
  const { module, permission, readBack, schemaVersion, tier } = edit;
  const { entity } = edit.effect as Row;
  return {
    confirmation: 'humanRequired',
    effect: {
      entity,
      kind: 'setRelationEffect',
      relationId: relation,
      schemaVersion,
    },
    kind: 'operationDefinition',
    label: label.slice(0, 80),
    module,
    operationId,
    permission,
    readBack,
    schemaVersion,
    tier,
  };
}

/** The lines whose parts count for what they name, and what moving one of them
 * is called; null where no action does it. */
export function costPlanMover(
  design: Json,
  entityId: string,
): { readonly lineEntity: string; readonly label: string } | null {
  const host = costPlanHosts(design).find((one) => one.entityId === entityId);
  const lines = lineStockBindings(design).find(
    ({ operationId }) => operationId === host?.operationId,
  )?.binding.host as
    { lineEntity: string; costFor?: { setBy?: string } } | undefined;
  const mover = rows(design, 'operations').find(
    ({ operationId }) => operationId === lines?.costFor?.setBy,
  );
  return lines && mover
    ? { lineEntity: lines.lineEntity, label: String(mover.label) }
    : null;
}

const fail = (sentence: string) =>
  refusal('CUSTOMIZE_COST_PLAN_INVALID', sentence);

export function applyCostPlan(
  authored: Json,
  patch: Extract<SingleCustomizationPatch, { kind: 'declareCostPlan' }>,
): Outcome | null {
  const host = costPlanHosts(authored).find((h) => h.entityId === patch.entity);
  if (!host)
    return fail(
      `Choose a record type you built whose lines take stock and put its cost on the record (${patch.entity}).`,
    );
  const way = host.countsFor.find((one) => one.value === patch.countsFor);
  if (patch.keeping === 'byLine' && host.chosen !== null)
    return fail(
      `The parts of ${host.label} count for what their line names already. That is chosen once.`,
    );
  if (patch.keeping === 'byLine' && !way)
    return fail(
      `Choose what the parts of ${host.label} count for from the list. A line needs a link to it, and it needs one to ${host.label} or to the record both belong to.`,
    );
  if ((patch.keeping === 'byLine') !== (patch.countsFor !== undefined))
    return fail('Say what parts count for only with that choice.');
  if (patch.keeping === 'byLine' && patch.stage !== undefined)
    return fail('Keep the planned cost in a change of its own.');
  const [relation, part, above] = way?.value.split(' ') ?? [];
  if (patch.keeping === 'no' && host.opened === null)
    return fail(`No plan of the cost is kept on ${host.label} now.`);
  if (
    patch.keeping === 'whenOpened' &&
    !host.stages.some((s) => s.value === patch.stage)
  )
    return fail(
      `Choose the stage of ${host.label} in which it counts as opened: not the one a new record starts in.`,
    );
  if (patch.keeping === 'whenOpened' && host.opened === patch.stage)
    return fail(`The plan of ${host.label} is kept at that stage already.`);
  // What a line names has a cost of its own from now on, and so a margin.
  const named = target(
    rows(authored, 'relations').find((r) => r.relationId === relation)
      ?.targetEntity,
  );
  const ofRecord = rows(authored, 'relations').some(
    (r) => r.relationId === part && r.ownership === 'parentScopedChild',
  );
  if (
    way &&
    // A line belongs to its record, which collects the costs.
    !ofRecord &&
    !((authored.costObjects ?? []) as readonly Row[]).some(
      (one) => one.entityId === named,
    )
  ) {
    const refused = collectCosts(authored, named);
    if (refused) return refused;
  }
  const { lineEntity: lines, sets } = lineStockBindings(authored).find(
    ({ operationId }) => operationId === host.operationId,
  )!.binding.host;
  // SETS-1: a part stays with the line it is a part of.
  const mover =
    relation && relation !== sets?.of
      ? lineMover(authored, relation, lines)
      : null;
  const next = list(authored, 'operations').map((operation) => {
    if (operation.operationId !== host.operationId) return operation;
    const lineStock = operation.lineStock as Json;
    const next = { ...(lineStock.host as Json) };
    if (way)
      return {
        ...operation,
        lineStock: {
          ...lineStock,
          host: {
            ...next,
            costFor: {
              relation,
              part,
              ...(above && { host: above }),
              ...(mover && { setBy: mover.operationId }),
            },
          },
        },
      };
    delete next.costPlan;
    return {
      ...operation,
      lineStock: {
        ...lineStock,
        host: {
          ...next,
          ...(patch.keeping === 'whenOpened' && {
            costPlan: { state: host.state, states: [patch.stage!] },
          }),
        },
      },
    };
  });
  authored.operations = mover ? [...next, mover] : next;
  copyEngineButtons(authored, patch.buttons);
  return null;
}

/** What the approver reads when it is added, changed or taken off. */
export function costPlanSentences(from: Row, to: Row): string[] {
  const before = new Map(costPlanHosts(from).map((h) => [h.entityId, h]));
  return costPlanHosts(to).flatMap((host) => {
    const counts =
      host.chosen !== null && !before.get(host.entityId)?.chosen
        ? [
            `The parts of each line of “${host.label}” count for what the line names: ${host.chosen}. A line that names one of another record is refused, wherever it is written, and a new line that names none gets the only one there is, where there is only one. Lines that name none stand apart.`,
            `The cost stays posted on “${host.label}”, as before: nothing is posted for this, and no closed month changes. What is put back, put right, scrapped or costs more later follows its line. A line that goes to another one takes its cost along once, on that day; the months before stay. The pages show it only to people who may see what items cost, it cannot be taken off again, and no permission is added.`,
            host.moves === null
              ? host.named
                ? `A line that is saved keeps what it names: every line must name one, and a link that must be there is not changed once the line is saved. For another one, add a new line that names it.`
                : `A line that is saved keeps what it names: something else in this design holds that link in place.`
              : `On the page of a “${host.label}” each line gets “${host.moves}”. Whoever may edit the line may use it: they read from which record to which one it goes, the day it counts from and the cost that goes along, and say yes. Where an edit of the line is refused, this is too. The assistant, links and automatic steps cannot use it.`,
          ]
        : [];
    return [...counts, ...planSentences(host, before.get(host.entityId))];
  });
}

function planSentences(host: CostPlanHost, from: CostPlanHost | undefined) {
  const was = from?.opened ?? null;
  if (was === host.opened) return [];
  if (host.opened === null)
    return [
      `“${host.label}” no longer keeps what its parts were planned to cost. Plans that were kept are shown nowhere, and stand again when this is added again.`,
    ];
  const stage = host.stages.find((s) => s.value === host.opened)?.label;
  return [
    `When a “${host.label}” moves to “${String(stage)}”, what its lines need and what each part costs then are kept: the item’s standard cost, or its average in stock where it has none. The cost is always compared with the first plan; opened again, a record shows beside it what changed. Work and services are not kept in stock, so they are named and not compared.`,
    `Its page shows planned, actual and the difference for each part, supplier bills and the total, only to people who may see what items cost. Records opened before this have no plan. Hours and overhead are in neither figure, nothing is posted and no permission is added.`,
  ];
}
