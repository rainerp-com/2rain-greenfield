/**
 * SAY-2: the press that makes draft orders out of the list of what is short
 * (`surfaces.list.ordersInto`), as it works today. Every need stands in the code
 * of the engine; the place is beside it. `M` is `make` in
 * `packages/postgres-provider/src/buying-orders.ts`.
 *
 * What is stated was pressed on PostgreSQL (`config-taken.proof.ts`). What is
 * enough of a ware (`ordersInto.enough`), and what else a list plans, stand in
 * `open` under keys of their own.
 */
import {
  OWN,
  registerConfigBlock,
  type Act,
  type ActRight,
  type Need,
  type Statement,
} from './config-contract.js';
import { itemFlowsOf } from './item-flow.js';
import { active, rows, target, type Json } from './record-fact.js';

const BLOCK = 'orders from a list';
const live = (design: unknown, section: string) =>
  rows(design, section).filter(active);
const linkOf = (design: unknown, id: unknown) =>
  live(design, 'relations').find(({ relationId }) => relationId === id);
const labelOf = (design: unknown, entityId: string) =>
  String(
    live(design, 'entities').find((one) => one.entityId === entityId)?.label ??
      entityId,
  );
/** M, `mayRead` and `create`: whoever presses it may make and read both. */
function rightsOf(
  design: unknown,
  item: string,
  made: readonly string[],
): readonly ActRight[] {
  const makes = made.map((entityId) =>
    target(
      live(design, 'operations').find(({ effect }) => {
        const { kind, entity } = effect as Json;
        return kind === 'createRecordEffect' && target(entity) === entityId;
      })?.permission,
    ),
  );
  const reads = [item, ...made].flatMap((entityId) =>
    live(design, 'queries')
      .filter(
        ({ queryType, sourceEntity, readModel }) =>
          target(sourceEntity) === entityId &&
          ['get', 'list'].includes(String(queryType)) &&
          !readModel,
      )
      .map(({ permission }) => target(permission)),
  );
  return [
    ...[...new Set(makes)].map((id) => ({ permissionId: id, to: 'press' })),
    ...[...new Set(reads)]
      .filter((id) => !makes.includes(id))
      .map((id) => ({ permissionId: id, to: 'read' })),
  ].filter(({ permissionId }) => permissionId !== '') as ActRight[];
}

function actsOf(design: unknown): readonly Act[] {
  return live(design, 'surfaces').flatMap((surface): Act[] => {
    const into = (surface.list as Json | undefined)?.ordersInto as
      Json | undefined;
    const flow =
      into &&
      itemFlowsOf(design).find(
        ({ figureId, direction }) =>
          figureId === into.figure && direction === 'supply',
      );
    if (!into || !flow) return [];
    const parent = linkOf(design, flow.parentRelationId);
    const [order, lines] = [
      target(parent?.targetEntity),
      target(parent?.sourceEntity),
    ];
    const item = target(linkOf(design, flow.itemRelationId)?.targetEntity);
    const of = (id: unknown) =>
      target(
        live(design, 'fields').find(({ fieldId }) => fieldId === id)?.entity ??
          linkOf(design, id)?.sourceEntity,
      );
    /** Those of its values that stand on this type. */
    const given = (entityId: string, ...ids: readonly unknown[]) =>
      ids
        .filter((id) => typeof id === 'string' && of(id) === entityId)
        .map((to) => ({ to: String(to) }));
    const says = [
      ...[into.supplier, into.place, into.name, into.currency],
      ...[into.expected, into.lineNumber, into.description, into.unit],
      ...[into.price, into.amount],
    ];
    const needs: Need[] = [
      {
        block: BLOCK,
        // M, `ItemsChanged`.
        says: 'nothing of these wares may have been ordered, or taken off an order, since the list was read',
        ...{ where: OWN, want: { kind: 'limit', values: [] } },
        cure: 'Look at the list again, and press once more.',
        ...{ refusal: 'changed', otherwise: 'refuse' },
      },
    ];
    return [
      {
        ...{ actId: `orders into ${order}`, block: BLOCK, entityId: item },
        label: `Make draft ${labelOf(design, order)}`,
        by: { kind: 'person', rights: rightsOf(design, item, [order, lines]) },
        ...{ shows: [], fills: [], needs },
        // M: each through the create of its own form, so what that form asks is
        // asked here, and nobody is there to type what is not put in.
        alsoMakes: [
          { entityId: order, copies: [], gives: given(order, ...says) },
          {
            entityId: lines,
            copies: [],
            gives: given(
              ...([lines, ...says, flow.parentRelationId] as const),
              ...[flow.itemRelationId, flow.quantityFieldId],
            ),
          },
        ],
      },
    ];
  });
}

registerConfigBlock({
  block: BLOCK,
  nature: {
    ...{ money: true, stock: false, givesRight: false },
    changed: { by: ['declareBuyingOrders'] },
    takenOff: { by: ['declareBuyingOrders'] },
  },
  reads: {
    surfaces: `surfaceId list(ordersInto(figure supplier place name currency
      expected lineNumber description unit price amount))`,
    relations: `relationId sourceEntity@ref targetEntity@ref
      lifecycle=active|retired`,
    operations: 'effect:createRecordEffect(entity@ref) permission@ref',
    queries: `queryType sourceEntity@ref permission@ref
      lifecycle=active|retired`,
  },
  open: {
    'surfaces.list.ordersInto.enough': 'engine: what is enough of a ware',
  },
  states: (design): Statement => ({ acts: actsOf(design) }),
});
