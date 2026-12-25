import { lineStockBindings } from '../../../canonical-model/src/line-stock.js';
import type { SingleCustomizationPatch } from '../patch.js';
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
}

type Row = Readonly<Json>;
const target = (value: unknown) =>
  String((value as { targetId?: unknown } | undefined)?.targetId);
const rows = (def: Row, key: string) =>
  ((def[key] ?? []) as readonly Row[]).filter((r) => r.lifecycle !== 'retired');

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
      !machine ||
      !isTenantId(host.entity) ||
      !collects.has(host.entity) ||
      issue?.costObjectLink === undefined ||
      // One table of a record's lines is its plan.
      seen.has(host.entity)
    )
      return [];
    seen.add(host.entity);
    const initial = target(machine.initialState);
    return [
      {
        entityId: host.entity,
        label: String(entity.label),
        operationId,
        opened: host.costPlan?.states[0] ?? null,
        state: String(machine.machineId).replace(':', ':derived_state_field.'),
        stages: (machine.states as readonly Row[])
          .filter((s) => s.stateId !== initial)
          .map((s) => ({ value: String(s.stateId), label: String(s.label) })),
      },
    ];
  });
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
  authored.operations = list(authored, 'operations').map((operation) => {
    if (operation.operationId !== host.operationId) return operation;
    const lineStock = operation.lineStock as Json;
    const next = { ...(lineStock.host as Json) };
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
  return null;
}

/** What the approver reads when it is added, changed or taken off. */
export function costPlanSentences(from: Row, to: Row): string[] {
  const before = new Map(costPlanHosts(from).map((h) => [h.entityId, h]));
  return costPlanHosts(to).flatMap((host) => {
    const was = before.get(host.entityId)?.opened ?? null;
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
  });
}
