import {
  draftLinkedDocument,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { withoutPlan, NEEDED_ON } from './made-plan.js';
import {
  changed,
  entity,
  field,
  ns,
  relation,
  type Json,
} from './part-for-record-designs.js';

/**
 * MADE-PLAN-1, the second trade: a rental yard that puts kits together for its
 * own fleet from things it buys. Its record has its own words, its lines their
 * own unit, and its lifecycle a stage nobody gave a meaning, one with a mark
 * and a shortcut past both. Names are test cases only.
 */
export const KIT = 'custom_kit_builds';
export const REPAIR = 'custom_repairs';
export const YARD_PLAN = {
  kind: 'declareMadePlan',
  entity: entity(KIT),
  planning: 'fromOrders',
  makes: relation(`${KIT}_kit`),
  quantity: field(`${KIT}_sets`),
  due: field(`${KIT}_ready_on`),
  neededOn: NEEDED_ON,
} as const;
export const YARD_COST = {
  kind: 'declareCostPlan',
  entity: entity(KIT),
  keeping: 'whenOpened',
  stage: `${ns}state.${KIT}_open`,
} as const;
/** Records whose lines take stock at cost and have a field called "Unit". The
 * Builder's form names no unit of the stock; `named` says that this is it. */
const taking = (label: string, linesLabel: string, named: boolean) =>
  function draft(authored: Json) {
    const change = draftLinkedDocument(
      authored,
      entity('location'),
      label,
      'exactDecimal',
      {
        linesLabel,
        valueLabel: 'Count',
        columns: [{ label: 'Unit', format: 'shortCode' }],
        reference: { label: 'Product', target: entity('item') },
        stock: 'demandAndTakeWithCost',
        recordCost: true,
      },
    ) as { patches: { kind: string; lines?: string }[] };
    return {
      ...change,
      patches: change.patches.flatMap((one) =>
        named && one.kind === 'declareLineStock'
          ? [{ ...one, unit: field(`${KIT}_lines_unit`) }]
          : // The stock lists count four kinds of record; repairs are no fifth.
            !named && one.kind === 'declareItemFlow'
            ? []
            : [one],
      ),
    };
  };
export function yardDesign(): Json {
  const base = withoutPlan();
  const steps: readonly ((authored: Json) => unknown)[] = [
    taking('Kit builds', 'Contents', true),
    // A third trade: a building repairer, whose "Unit" can be a flat.
    taking('Repairs', 'Materials', false),
    () => ({
      kind: 'addLink',
      entity: entity(KIT),
      label: 'Kit',
      target: entity('item'),
    }),
    () => ({
      kind: 'addField',
      entity: entity(KIT),
      field: { label: 'Sets', type: 'number' },
    }),
    () => ({
      kind: 'addField',
      entity: entity(KIT),
      field: { label: 'Ready on', type: 'date' },
    }),
    () => ({
      kind: 'extendLifecycle',
      entity: entity(KIT),
      states: [{ label: 'Laid out' }, { label: 'Waiting', role: 'inProgress' }],
      transitions: [
        { label: 'Lay out', from: 'Draft', to: 'Laid out' },
        { label: 'Wait', from: 'Laid out', to: 'Waiting' },
        { label: 'Go on', from: 'Waiting', to: 'Open' },
        { label: 'Start', from: 'Laid out', to: 'Open' },
      ],
    }),
    // This owner says that only an open build counts toward stock planning.
    () => ({
      kind: 'declareItemFlow',
      schemaVersion: 'v6',
      label: 'Kit builds',
      direction: 'demand',
      recordType: entity(KIT),
      lines: relation(`${KIT}_lines_parent`),
      item: relation(`${KIT}_lines_product`),
      quantity: field(`${KIT}_lines_count`),
      settled: { kind: 'lineStock' },
      states: [`${ns}state.${KIT}_open`],
    }),
    () => YARD_PLAN,
    () => YARD_COST,
    () => ({
      ...YARD_COST,
      entity: entity(REPAIR),
      stage: `${ns}state.${REPAIR}_open`,
    }),
  ];
  return steps.reduce<Json>(
    (authored, step) => changed(authored, step(authored) as CustomizationPatch),
    base,
  );
}
