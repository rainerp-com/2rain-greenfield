/**
 * SHOP-RESULT-2, "Result by..." for goods: which links say whose cost it is when
 * goods are sold, used, counted or scrapped. The form offers what the design's own
 * stock actions name, every refusal is a sentence, the approver reads what changes,
 * and a design without it keeps its bytes. Trades differ, the change does not: jobs
 * that take parts here, a depot's shelves in another company.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  declaresGoodsMarks,
  goodsLinksProblem,
  goodsMarkSources,
  GOODS_MARK_OPERATION_READER,
} from '../../packages/canonical-model/src/ledger-dimension.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { ledgerDimensionCatalogOf } from '../../packages/compiler/src/document-posting-admission.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { resultMarkLists } from '../../packages/customization/src/apply/declare-result-mark.js';
import { resultMarkSentences } from '../../packages/customization/src/result-mark-words.js';
import {
  BILL_SHOP,
  goodsMarksDesign,
  JOB_SHOP,
  PLACE_SHOP,
  SHOP,
} from '../helpers/goods-marks-design.js';
import { entity, JOB, type Json } from '../helpers/part-for-record-designs.js';

const plain = goodsMarksDesign(true);
const member = (over: Json = {}) =>
  CustomizationPatchSchema.parse({
    kind: 'declareResultMark',
    entity: SHOP,
    name: 'Shop',
    sources: [PLACE_SHOP],
    ...over,
  });
const applied = (design: Json, ...chain: ReturnType<typeof member>[]) => {
  const result = applyCustomizationPatches(design, chain, undefined, true);
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return result.authored as Json;
};
const refusal = (design: Json, ...chain: ReturnType<typeof member>[]) => {
  const result = applyCustomizationPatches(design, chain, undefined, true);
  assert.ok(result.status === 'refused', 'the change was taken');
  return result.message;
};
const later = (sources: string[]) => {
  const { name: _name, ...rest } = member({ sources }) as Json;
  void _name;
  return CustomizationPatchSchema.parse(rest);
};
const kinds = (design: Json) => design.ledgerDimensions as Json[];

test('a place, a record that goods are for and a bill are offered, each in words', () => {
  const offer = resultMarkLists(plain).find((o) => o.entityId === SHOP)!;
  const words = Object.fromEntries(
    offer.sources.map(({ value, label }) => [value, label]),
  );
  assert.equal(words[JOB_SHOP], 'Goods taken for Jobs: “Shop”');
  assert.equal(
    words[PLACE_SHOP],
    'Goods of each Location, when nothing else says it: “Shop”',
  );
  assert.equal(words[BILL_SHOP], 'Outside bill: “Shop”');
  const roles = goodsMarkSources(plain);
  assert.equal(roles.get(entity(JOB)), 'record');
  assert.equal(roles.get(entity('location')), 'place');
  assert.equal(roles.get(entity('custom_jobs_lines_stock_slip')), 'paper');
  assert.equal(roles.get(entity('custom_jobs_lines_stock_slip_lines')), 'line');
  assert.equal(roles.get(entity('stock_count')), 'paper');
});

test('the links are kept with the kind, sorted, and more can be added later', () => {
  const first = applied(plain, member());
  assert.deepEqual(kinds(first), [
    {
      dimensionId: 'shop',
      entityId: SHOP,
      label: 'Shop',
      goodsLinks: [PLACE_SHOP],
    },
  ]);
  const both = applied(first, later([JOB_SHOP]));
  assert.deepEqual(kinds(both)[0]!.goodsLinks, [JOB_SHOP, PLACE_SHOP].sort());
  assert.match(refusal(first, later([PLACE_SHOP])), /already gives a mark/u);
  const catalog = ledgerDimensionCatalogOf(
    normalizeApplicationPackage(both) as never,
  )!;
  assert.deepEqual(
    (catalog.kinds[0] as unknown as { goods: unknown }).goods,
    [JOB_SHOP, PLACE_SHOP].sort().map((relationId) => ({
      relationId,
      entityId: relationId === PLACE_SHOP ? entity('location') : entity(JOB),
      ...(relationId === PLACE_SHOP && { place: true }),
    })),
  );
});

test('only a design whose goods name a kind asks for the new reader', () => {
  const floors = (design: Json) =>
    postingOperationReaderFloors(normalizeApplicationPackage(design));
  assert.equal(declaresGoodsMarks(plain), false);
  assert.equal(floors(plain).includes(GOODS_MARK_OPERATION_READER), false);
  const papers = applied(plain, member({ sources: [BILL_SHOP] }));
  assert.equal(floors(papers).includes(GOODS_MARK_OPERATION_READER), false);
  assert.ok(
    floors(applied(plain, member())).includes(GOODS_MARK_OPERATION_READER),
    'an older runtime would read the release without its links',
  );
});

test('a design made by hand is refused where a link cannot give the kind', () => {
  const problem = (goodsLinks: string[], shared = true) => {
    const design = structuredClone(applied(plain, member()));
    kinds(design)[0]!.goodsLinks = goodsLinks;
    return goodsLinksProblem(
      normalizeApplicationPackage(design) as never,
      (id) =>
        id === SHOP && !shared
          ? 'entityOwned'
          : id === entity(JOB)
            ? 'entityOwned'
            : 'tenantShared',
    );
  };
  assert.equal(problem([JOB_SHOP, PLACE_SHOP].sort()), undefined);
  assert.equal(
    problem([JOB_SHOP, PLACE_SHOP].sort().reverse()),
    [JOB_SHOP, PLACE_SHOP].sort()[0],
  );
  // A bill books no goods; a link to another list names none of these.
  assert.equal(problem([BILL_SHOP]), BILL_SHOP);
  const makes = `northstar.app:relation.${JOB}_makes`;
  assert.equal(problem([makes]), makes);
  // One company's shop on a shelf that all of them share.
  assert.equal(problem([PLACE_SHOP], false), PLACE_SHOP);
});

test('the approver reads that goods keep the shop of the day they went', () => {
  const words = resultMarkSentences(plain, applied(plain, member()));
  assert.match(words[0]!, /Goods of each Location, when nothing else says it/u);
  assert.match(
    words.at(-1)!,
    /then the record they are taken for, then the place/u,
  );
  assert.match(
    words.at(-1)!,
    /also when the place belongs to another Shop by then/u,
  );
  assert.equal(
    resultMarkSentences(plain, applied(plain, member({ sources: [BILL_SHOP] })))
      .length,
    2,
    'a kind without goods got a sentence about them',
  );
});
