/**
 * SUPPLIER-CREDIT-1 without a database: the cents of a part, what a credit for
 * goods sent back must be, the two Customize changes rebuilt from what was
 * stored, and the words of every refusal.
 */
import { stockUnitsOut } from '../../packages/postgres-provider/src/customization-service.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  bindOpenItems,
  bindProgress,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  draftRecordAdditions,
  matchesLinkedDocument,
  recordAdditionOffers,
  savedRecordAdditions,
} from '../../packages/customization/src/index.js';
import {
  backMinor,
  type BackPosition,
} from '../../packages/postgres-provider/src/document-stock-back-cost.js';
import { exact } from '../../packages/postgres-provider/src/inventory-valuation.js';
import { supplierCreditRefusal } from '../../packages/postgres-provider/src/supplier-credit-words.js';
import {
  NAMES,
  PRICE_DIFFERENCE,
  supplierCreditDesign,
} from '../helpers/supplier-credit-design.js';

type Row = Record<string, unknown>;
const design = supplierCreditDesign();
const credit = 'northstar.app:entity.custom_supplier_credit';

/** Parts of `units` worth `minor` cents, taken one after another. */
const parts = (
  start: Omit<BackPosition, 'goneUnits' | 'goneMinor'>,
  quantities: readonly string[],
) => {
  let units = 0;
  let minor = 0n;
  return quantities.map((quantity) => {
    const cents = backMinor(
      { ...start, goneUnits: String(units), goneMinor: String(minor) },
      exact(quantity),
    );
    units += Number(quantity);
    minor += cents;
    return Number(cents);
  });
};

test('the parts of a return never lose or make a cent', () => {
  // Billed: 3 at 3.3333 is 10.00.
  const billed = { billed: true, units: '3', minor: '1000' };
  assert.deepEqual(parts(billed, ['1', '1', '1']), [333, 334, 333]);
  assert.deepEqual(parts(billed, ['2', '1']), [667, 333]);
  // Not billed: 2 at 1.335 is 2.67; the bill for the one that stays is 1.34.
  const open = {
    billed: false,
    units: '2',
    minor: '267',
    unitMinorN: '1335',
    unitMinorD: '10',
  };
  assert.deepEqual(parts(open, ['1']), [133]);
  assert.deepEqual(parts(open, ['1', '1']), [133, 134]);
  assert.throws(() => parts(billed, ['4']), /More is stated/u);
  assert.throws(() => parts(billed, ['0']), /More is stated/u);
});

/** The design with one thing changed: bound, or the sentence it is refused by. */
const bound = (change: (app: Row, item: Row) => void = () => undefined) => {
  const app = structuredClone(
    normalizeApplicationPackage(structuredClone(design.authored) as never),
  ) as unknown as Row;
  const item = (app.openItems as Row[]).find((i) => i.entityId === credit)!;
  change(app, item);
  const result = bindOpenItems(app as never);
  return result.status === 'bound' ? 'bound' : JSON.stringify(result);
};

test('a credit for goods sent back is exactly that, on Price difference, with tax only beside its bill', () => {
  assert.equal(bound(), 'bound');
  const refusedBy = (words: RegExp, change: (app: Row, item: Row) => void) =>
    assert.match(bound(change), words);
  const mapping = (app: Row) =>
    (app.openItemPostings as Row[]).find((p) => p.openItemEntityId === credit)!;

  refusedBy(/a required link to one return/u, (_, item) => {
    (item.returned as Row).returnRelationId =
      'northstar.app:relation.custom_supplier_credit_supplier';
  });
  refusedBy(/and a quantity/u, (_, item) => {
    (item.returned as Row).quantityFieldId =
      'northstar.app:field.custom_supplier_credit_lines_amount';
  });
  for (const taxed of [credit, design.bills])
    refusedBy(/have sales tax together or not at all/u, (app) => {
      app.documentTaxes = [{ entityId: taxed }];
    });
  // Another account beside, or instead of, Price difference.
  refusedBy(/no other account|may not|Price difference/u, (app) => {
    const role = mapping(app).counterRole as Row;
    role.allowedRoleIds = [PRICE_DIFFERENCE, 'northstar.ledger:role.expense'];
  });
});

test('an ordinary bill or credit may not name Price difference', () => {
  const plain = 'northstar.app:entity.custom_agreed_credit';
  for (const entity of [plain, design.bills])
    assert.notEqual(
      bound((app) => {
        const rule = (app.openItemPostings as Row[]).find(
          (p) => p.openItemEntityId === entity,
        )!;
        rule.counterRole = {
          defaultRoleId: PRICE_DIFFERENCE,
          allowedRoleIds: [PRICE_DIFFERENCE],
        };
      }),
      'bound',
      entity,
    );
});

test('both changes are read back from what was stored, and only as they were', () => {
  const [goodsBack, , note] = design.patches.slice(-3);
  const before = supplierCreditDesign('starter').authored;
  assert.deepEqual(savedRecordAdditions(before, goodsBack), {
    target: design.arrivals,
    boxes: { goodsBack: { label: NAMES.sent, againLabel: NAMES.again } },
  });
  const changed = structuredClone(goodsBack) as unknown as { patches: Row[] };
  changed.patches.pop();
  assert.equal(savedRecordAdditions(before, changed), undefined);

  const back = supplierCreditDesign('goodsBack').authored;
  assert.equal(matchesLinkedDocument(back, note), true);
  // Offered once, on the arrivals only.
  const offer = (authored: unknown, entity: string) =>
    recordAdditionOffers(authored, entity)?.goodsBack?.state;
  assert.equal(offer(before, design.arrivals), 'offered');
  assert.equal(offer(back, design.arrivals), 'present');
  assert.notEqual(offer(before, design.bills), 'offered');
  assert.equal(
    draftRecordAdditions(back, design.arrivals, {
      goodsBack: { label: 'Again', againLabel: 'And again' },
    }),
    null,
  );
});

test('both rights are given by name only; no other right is made or changed', () => {
  const rights = (authored: Row) =>
    new Map(
      (authored.permissions as Row[]).map((p) => [String(p.permissionId), p]),
    );
  const before = rights(supplierCreditDesign('starter').authored);
  const added = [...rights(supplierCreditDesign('goodsBack').authored)].filter(
    ([id, right]) => {
      const was = before.get(id);
      if (was) assert.deepEqual(right, was, id);
      return !was;
    },
  );
  assert.deepEqual(
    added
      .filter(([, right]) => right.byNameOnly === true)
      .map(([id]) => id.split('.').at(-1)),
    [
      'custom_sent_back_to_supplier_action_move_goods',
      'custom_taken_in_again_action_move_goods',
    ],
    'a role that holds every permission may send goods back',
  );
});

test('every refusal is a sentence that names no code', () => {
  const said = (message: string) => supplierCreditRefusal(new Error(message));
  assert.equal(said('ledger.closedBooks'), undefined);
  for (const key of [
    'taxed',
    'returnMissing',
    'lineOfAnotherReturn',
    'nothingWaits',
    'stockNotInBooks',
    'lineTwice',
    'supplierDiffers',
    'currencyDiffers',
    'beforeReturn',
    'quantityMissing',
    'amountMissing',
    'accountMissing',
    'accountInactive',
    'notInBooks',
    'exceedsDue',
    'voidUnavailable',
    'neverHeardOf',
    'moreThanReturned: 4 5',
  ]) {
    const words = said('supplierCredit.' + key)!;
    assert.match(words, /^[A-Z].*\.$/u, key);
    assert.doesNotMatch(words, /supplierCredit|undefined/u, key);
  }
  assert.match(
    said('supplierCredit.accountMissing')!,
    /Use “Add or change an account \(put account\)” to add one of the kind “Price difference”.*add it in Customize; it comes with “Books”/u,
  );
  assert.match(
    said('supplierCredit.moreThanReturned: 0 1')!,
    /credited or back in stock already/u,
  );
  // BATCH-258: entering the credit does not free the bill; only the goods do.
  const stays = said('billClaim.goodsReturned')!;
  assert.match(stays, /so the bill stays as it is/u);
  assert.match(stays, /credit note for those goods corrects it/u);
  assert.match(stays, /Only when all of them are taken in again/u);
  assert.match(stays, /void that credit first/u);
  assert.match(
    said('supplierCredit.stockNotInBooks')!,
    /does not keep its stock in the books.*ordinary credit note/u,
  );
});

test('BATCH-258: going to a design without the return is refused in words while a credit is expected', () => {
  const refused = (n: string) =>
    stockUnitsOut(
      Object.assign(new Error('stock.creditsWaiting'), { detail: n }),
    );
  assert.equal(refused('1')?.code, 'CUSTOMIZE_SUPPLIER_CREDITS_WAITING');
  assert.match(
    refused('1')!.message,
    /1 return waits for the supplier’s credit.*Enter the credit for the goods sent back, or take the goods in again, then try again\./u,
  );
  assert.match(refused('2')!.message, /2 returns wait .* show them\./u);
  assert.equal(refused('0'), null);
});

test('BILL-FIRST-1: goods of an order never go back uncounted', () => {
  const model = normalizeApplicationPackage(
    supplierCreditDesign('goodsBack').authored,
  );
  assert.equal(bindProgress(model).status, 'bound');
  const uncounted = structuredClone(model) as unknown as {
    progressLinks: { targetHeaderType: string }[];
  };
  const all = uncounted.progressLinks.length;
  uncounted.progressLinks = uncounted.progressLinks.filter(
    (link) => !/sent_back|came_again|again/u.test(link.targetHeaderType),
  );
  assert.ok(uncounted.progressLinks.length < all);
  assert.match(
    JSON.stringify(bindProgress(uncounted as unknown as typeof model)),
    /count against the order line/u,
  );
});
