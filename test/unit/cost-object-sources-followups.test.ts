// COST-OBJECT-SOURCES-2, part B: the review follow-ups of
// COST-OBJECT-SOURCES-1. An owner adds "Record part costs" to lines that
// already take stock with cost (L5), in Customize or through the drafter (one
// shared choice); the panel's coverage sentence says only what is true (L1,
// L2); a take whose record can no longer carry its cost is refused in plain
// words (M1).
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  compileInSandbox,
  deriveLineStockIds,
  draftLineStock,
  lineStockSentence,
  lineStockTargets,
  preparePatchForRecording,
  renderReleaseDiff,
} from '../../packages/customization/src/index.js';
import { LINE_STOCK_SENTENCES } from '../../packages/customization/src/apply/line-stock.js';
import { declaresStockCostObject } from '../../packages/canonical-model/src/document-posting.js';
import { profitabilityCoverage } from '../../apps/web/src/engine-answers/costing.js';
import {
  InventoryPostingError,
  translateInventoryPostingError,
} from '../../packages/postgres-provider/src/inventory-posting-service.js';
import {
  NS,
  acknowledgement,
  applyChainWithArrivals as applyChain,
  baseWithArrivals as base,
  ent,
  hostChange,
  lineStockMember,
  parse,
  rel,
  serializeRelease,
  tip,
  type Authored,
} from '../helpers/line-stock-fixture.js';

type Row = Record<string, unknown>;
const rows = (a: Authored, key: string) => (a[key] ?? []) as Row[];
const PARTS = { noun: 'parts' } as const;
const costObject = {
  kind: 'declareJournalCostObject',
  entityId: ent('repair_order'),
  scope: 'line',
  relationId: rel('journal_repair_order'),
  operationId: `${NS}:operation.bookkeeping_draft_post`,
};
const withCost = lineStockMember(PARTS, { costing: 'withCost' });
const addLink = lineStockMember(PARTS, {
  costing: 'withCost',
  costObjectLink: 'record',
});
const ids = deriveLineStockIds(ent('repair_order_lines'));

function applied(chain: readonly unknown[]): Authored {
  const result = applyChain(chain);
  assert.equal(
    result.status,
    'applied',
    JSON.stringify(result.status === 'applied' ? null : result),
  );
  return (result as { authored: Authored }).authored;
}
const block = (a: Authored, operationId: string) =>
  rows(a, 'operations').find((o) => o.operationId === operationId)
    ?.documentPosting as Row;

test('existing lines that take stock with cost gain the link, and nothing else changes', () => {
  const before = applied([hostChange(), costObject, withCost]);
  const after = applied([hostChange(), costObject, withCost, addLink]);
  const issue = block(after, ids.issueOperationId);
  assert.equal(issue.costObjectLink, (issue.roles as Row).costObject);
  assert.equal(declaresStockCostObject(after), true);
  // The same release as declaring the link at once.
  assert.deepEqual(after, applied([hostChange(), costObject, addLink]));
  // Only the issue binding differs from before.
  const strip = (a: Authored) => {
    const copy = structuredClone(a);
    delete block(copy, ids.issueOperationId).costObjectLink;
    return copy;
  };
  assert.deepEqual(strip(after), before);
});

test('the edit refuses anything but adding the link', () => {
  const sentence = LINE_STOCK_SENTENCES.costObjectLink('Repair order');
  const refused = (chain: readonly unknown[]) => {
    const result = applyChain(chain);
    assert.equal(
      result.status,
      'refused',
      'an edit changed more than the link: ' + JSON.stringify(result),
    );
    return (result as { message: string }).message;
  };
  // Lines that take stock quantity only cannot gain the link by it.
  assert.equal(
    refused([hostChange(), costObject, lineStockMember(PARTS), addLink]),
    sentence,
  );
  // A record type that is not a cost object.
  assert.equal(refused([hostChange(), withCost, addLink]), sentence);
  // Already linked.
  assert.equal(
    refused([hostChange(), costObject, addLink, addLink]),
    LINE_STOCK_SENTENCES.duplicate,
  );
  // Without the link, or with another choice changed, it is a second
  // declaration of the same lines and stays refused as before.
  for (const other of [
    withCost,
    lineStockMember(
      { noun: 'spares' },
      {
        costing: 'withCost',
        costObjectLink: 'record',
      },
    ),
  ])
    assert.match(
      refused([hostChange(), costObject, withCost, other]),
      /already|one block|exists/iu,
    );
});

test('review C2 and L2: the edit refuses a member that also asks for anything else, one field at a time', () => {
  const link = { costing: 'withCost', costObjectLink: 'record' };
  const asks: Record<string, Record<string, unknown>> = {
    'a hold': { hold: { on: [`${NS}:operation.custom_repair_order_start`] } },
    'a take step': {
      take: { when: 'button', inStates: [`${NS}:state.custom_open`] },
    },
    'an approval exception': { beforeApproval: { take: [] } },
    'a return panel': { returnPanel: true },
    'settle moves': { settledOn: [`${NS}:operation.custom_done`] },
    'put-back moves': { putBackOn: [`${NS}:operation.custom_done`] },
    'another item': { item: rel('repair_order_lines_other') },
    'another quantity': { quantity: `${NS}:field.custom_other_qty` },
    'a unit': { unit: `${NS}:field.custom_repair_order_lines_unit` },
    'a per-slip limit': { limitPerSlip: `${NS}:field.custom_limit` },
    'another location': {
      location: { on: 'line', link: rel('repair_order_lines_take_from') },
    },
  };
  for (const [what, extra] of Object.entries(asks)) {
    const result = applyChain([
      hostChange(),
      costObject,
      withCost,
      lineStockMember(PARTS, { ...link, ...extra }),
    ]);
    assert.notEqual(
      result.status,
      'applied',
      `an edit asking for ${what} was applied with it ignored`,
    );
  }
});

test('the form and the drafter offer the edit from one catalog', () => {
  const marked = applied([hostChange(), costObject, withCost]);
  const target = lineStockTargets(marked).find(
    (t) => t.recordType === ent('repair_order'),
  );
  assert.ok(target, 'the existing lines were not offered');
  assert.equal(target.adds, 'costObjectLink');
  assert.deepEqual(target.costings, ['withCost']);
  assert.equal(target.items.length, 1);
  assert.match(lineStockSentence(target), /from now on/u);
  const choice = {
    kind: 'declareLineStock',
    lineTable: target.lines,
    item: target.items[0]!.id,
    quantity: target.quantities[0]!.id,
    location: { on: target.locations[0]!.on, link: target.locations[0]!.id },
    costing: 'withCost',
    costObjectLink: 'record',
  };
  const member = draftLineStock([target], choice);
  assert.equal(
    applyChain([hostChange(), costObject, withCost, member]).status,
    'applied',
  );
  const without: Record<string, unknown> = { ...choice };
  delete without.costObjectLink;
  assert.throws(
    () => draftLineStock([target], without),
    /the only change left is to record part costs/u,
  );
  // Review C2: the drafter refuses the same extra asks, never drops them.
  for (const extra of [
    { hold: { on: ['x'] } },
    { takeIn: ['x'] },
    { beforeApproval: { take: ['x'] } },
  ])
    assert.throws(
      () => draftLineStock([target], { ...choice, ...extra }),
      /the only change left is to record part costs/u,
      JSON.stringify(extra),
    );
  // Not offered once linked, without cost, or off a cost object. The one other
  // thing recorded lines may still gain is part returns (RETURN-PART-2).
  for (const chain of [
    [hostChange(), costObject, addLink],
    [hostChange(), costObject, lineStockMember(PARTS)],
    [hostChange(), withCost],
  ])
    assert.equal(
      lineStockTargets(applied(chain)).some(
        (t) => t.recordType === ent('repair_order') && t.adds !== 'partReturns',
      ),
      false,
      JSON.stringify(chain.at(-1)),
    );
});

test('the approval says the link applies from now on', () => {
  const from = applied([hostChange(), costObject, withCost]);
  const to = applied([hostChange(), costObject, withCost, addLink]);
  const text = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: from as never,
    to: to as never,
    storage: [],
  }).lines.join('\n');
  assert.match(
    text,
    /From now on.*records its cost of sales on its "Repair order".*Slips confirmed before this change keep the posting they had/u,
  );
});

test('the edited release compiles', async () => {
  const chain = [hostChange(), costObject, withCost, addLink];
  const ok = await compileInSandbox({
    acknowledgement: acknowledgement(),
    base: base(),
    chain: chain.map(parse).map((patch) => preparePatchForRecording(patch)),
    tip: serializeRelease(tip()),
  });
  assert.equal(
    ok.status,
    'compiled',
    JSON.stringify(ok.status === 'compiled' ? '' : ok).slice(0, 1500),
  );
});

test('the coverage sentence lists parts as missing only when some are', () => {
  // A zero-value take, or a link with nothing taken yet: nothing left out.
  assert.equal(
    profitabilityCoverage(['journal'], 0),
    'Margin counts manual journals only. Not in it: invoices, bills and time recorded for this record (time is not posted to the ledger).',
  );
  assert.equal(
    profitabilityCoverage(['journal', 'document', 'stock'], 2),
    'Margin counts journals, the invoice or bill lines that name this record and the cost of parts taken from stock for it. Not in it: parts taken from stock and time recorded for this record (time is not posted to the ledger). 2 part lines taken from stock for this record have no cost here: stock accounting is off, the take does not record its cost on this record, or its journal is held.',
  );
  // A server before 0200 keeps the old wording.
  assert.match(profitabilityCoverage(['journal']), /parts taken from stock/u);
  assert.match(
    profitabilityCoverage(['stock'], 0, 1),
    /A put back is waiting to post; the parts' cost still counts here until it posts\.$/u,
  );
  assert.match(
    profitabilityCoverage(['stock'], 0, 2),
    /2 put backs are waiting to post; the parts' cost still counts here until they post\.$/u,
  );
});

test('a take whose record cannot carry its cost is refused in plain words', () => {
  const translated = translateInventoryPostingError({
    code: 'P0001',
    message: 'ledger.costObjectUnavailable',
  });
  assert.ok(translated instanceof InventoryPostingError);
  assert.equal(translated.code, 'INVENTORY_STOCK_ACCOUNTING_REFUSED');
  assert.match(
    translated.message,
    /archived.*Restore the record or ask for access to it.*never posted without its record/u,
  );
});
