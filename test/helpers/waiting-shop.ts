/**
 * SHOP-PLAN-3: two trades whose work waits for several others, for time to
 * pass and for a place to stand, made only of Customize members on top of
 * `several-shop.ts`. A workshop (a Job on a Station, then on a Rack) and a
 * bakery (a Batch in an Oven, then on a Trolley). No code names either.
 */
import type {
  CustomizationPatch,
  WorkPlanRevision,
} from '../../packages/customization/src/index.js';
import { patch } from './line-host-fixture.js';
import { severalChain, severalPlan, type SeveralShop } from './several-shop.js';
import {
  applied,
  id,
  local,
  WORKSHOP,
  type Row,
  type Shop,
} from './work-plan-shop.js';

export const BAKERY: Shop = {
  work: 'Batch',
  resource: 'Oven',
  stages: {
    quoted: 'Asked for',
    agreed: 'To bake',
    started: 'Baking',
    done: 'Baked',
    none: 'Thrown away',
  },
};
const trade = (shop: Shop, second: string): SeveralShop => ({
  shop,
  second,
  says: { label: 'Clean', type: 'yesNo' },
  from: '08:00',
  to: '16:00',
  capacity: true,
  links: [second],
  fields: [
    { label: 'Hours after it', type: 'decimal', scale: 2 },
    { label: 'Next within', type: 'decimal', scale: 2 },
    { label: 'Hours it stands', type: 'decimal', scale: 2 },
    { label: 'Places it takes', type: 'number' },
  ],
  choices: {},
});
export const PAINTED = trade(WORKSHOP, 'Rack');
export const BAKED = trade(BAKERY, 'Trolley');

export const field = (shop: Shop, name: string) =>
  id('field', `${local(shop.work)}_${name}`);
export const link = (shop: Shop, name: string) =>
  id('relation', `${local(shop.work)}_${name}`);

/** The two ways to wait for several: a list on the work, and a link of what
 * goes into it, read from the other side. */
export const severalWaits = ({ shop }: SeveralShop): Row => ({
  afterRowsRelationId: link(shop, 'lines_piece'),
  intoRelationId: link(shop, 'goes_into'),
});

/** All but the plan: the shop, its list “Pieces” and its link “Goes into”. */
export function waitingChain(
  base: Row,
  one: SeveralShop,
): CustomizationPatch[] {
  const work = id('entity', local(one.shop.work));
  return [
    ...severalChain(base, one),
    ...[
      { kind: 'addLink', label: 'Goes into', entity: work, target: work },
      {
        kind: 'addLineTable',
        entity: work,
        label: 'Pieces',
        fields: [{ label: 'Note', type: 'text' }],
      },
      {
        kind: 'addLink',
        label: 'Piece',
        entity: work + '_lines',
        target: work,
      },
    ].map((value) => patch(value)),
  ];
}
export function waitingShop(
  base: Row,
  one: SeveralShop,
  choices: Row,
): { chain: CustomizationPatch[]; revision: WorkPlanRevision; authored: Row } {
  const chain = waitingChain(base, one);
  const revision = severalPlan(base, chain, one, choices);
  const all = [...chain, revision as unknown as CustomizationPatch];
  return { chain: all, revision, authored: applied(base, all) };
}
