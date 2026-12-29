// COST-OBJECT-SOURCES-1: an owner marks a record type as a cost object and
// lets its lines take stock with cost; in Customize or through the drafter
// (one shared choice), the take records its cost of sales on the record. The
// compiled release requires the reader rung that carries the record onto the
// cost line, and the compiler refuses the link on anything but the issue's
// own record.
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  compileInSandbox,
  deriveLineStockIds,
  draftLineStock,
  lineStockTargets,
  preparePatchForRecording,
  renderReleaseDiff,
} from '../../packages/customization/src/index.js';
import { LINE_STOCK_SENTENCES } from '../../packages/customization/src/apply/line-stock.js';
import {
  declaresStockCostObject,
  STOCK_COST_OBJECT_OPERATION_READER,
} from '../../packages/canonical-model/src/document-posting.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { profitabilityCoverage } from '../../apps/web/src/engine-answers/costing.js';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { compileRental } from '../helpers/line-totals-fixture.js';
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
import { withoutLineNumbers } from '../helpers/without-line-numbers.js';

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
const recorded = lineStockMember(PARTS, {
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

test('the take names its own record as the cost line’s record, and needs its rung', () => {
  const to = applied([hostChange(), costObject, recorded]);
  const issue = block(to, ids.issueOperationId);
  assert.equal(issue.costing, 'movingAverage');
  assert.equal(
    issue.costObjectLink,
    (issue.roles as Row).costObject,
    'the issue named another link than its own record',
  );
  assert.equal(
    'costObjectLink' in block(to, ids.returnOperationId),
    false,
    'a return mirrors its issue; it declares nothing of its own',
  );
  assert.equal(declaresStockCostObject(to), true);
  assert.equal(
    postingOperationReaderFloors(withoutLineNumbers(to))[0],
    STOCK_COST_OBJECT_OPERATION_READER,
    'a runtime that drops the record could serve this release',
  );
  // Without the choice the take is as before.
  const plain = applied([
    hostChange(),
    costObject,
    lineStockMember(PARTS, { costing: 'withCost' }),
  ]);
  assert.equal('costObjectLink' in block(plain, ids.issueOperationId), false);
  assert.equal(declaresStockCostObject(plain), false);
});

test('the choice needs cost and a cost-object record type', () => {
  const sentence = LINE_STOCK_SENTENCES.costObjectLink('Repair order');
  for (const chain of [
    [hostChange(), recorded],
    [
      hostChange(),
      costObject,
      lineStockMember(PARTS, { costObjectLink: 'record' }),
    ],
  ]) {
    const result = applyChain(chain);
    assert.ok(
      result.status === 'refused' && result.message === sentence,
      JSON.stringify(result.status === 'applied' ? 'applied' : result),
    );
  }
});

test('the approval says where the part cost goes', () => {
  const from = applied([hostChange(), costObject]);
  const to = applied([hostChange(), costObject, recorded]);
  const added = (key: string, idKey: string, constructKind: string) =>
    rows(to, key)
      .filter((r) => !rows(from, key).some((o) => o[idKey] === r[idKey]))
      .map((r) => ({
        changeKind: 'added',
        constructKind,
        subjectId: String(r[idKey]),
      }));
  const text = renderReleaseDiff({
    diff: {
      changes: [
        ...added('entities', 'entityId', 'entityDefinition'),
        ...added('operations', 'operationId', 'operationDefinition'),
      ],
    } as never,
    from: from as never,
    to: to as never,
    storage: [],
  }).lines.join('\n');
  assert.match(
    text,
    /records its cost of sales on its "Repair order".*reverses the cost on the same Repair order/u,
  );
});

// STOCK-BOOKS-CARRY-2 (ruling O2): recording part costs in profit changes what
// the journal says, so the accounts are confirmed again, for both actions.
test('the approval says that recording part costs asks for the accounts again', () => {
  const plain = lineStockMember(PARTS, { costing: 'withCost' });
  const from = applied([hostChange(), costObject, plain]);
  const render = (to: ReturnType<typeof applied>) =>
    renderReleaseDiff({
      diff: { changes: [] } as never,
      from: from as never,
      to: to as never,
      storage: [],
    }).lines.filter((line) => /it stops when this goes live/u.test(line));
  assert.deepEqual(render(from), []);
  const said = render(applied([hostChange(), costObject, plain, recorded]));
  assert.equal(said.length, 2, said.join('\n'));
  for (const line of said)
    assert.match(
      line,
      /^Where a company has stock accounting switched on for “[^”]+” on “[^”]+”, it stops when this goes live, until the accounts are confirmed again\.$/u,
    );
});

test('the drafter offers the choice only where the builder does', () => {
  const marked = applied([hostChange(), costObject]);
  const target = lineStockTargets(marked).find(
    (t) => t.recordType === ent('repair_order'),
  );
  assert.ok(target?.recordsCost, 'a cost-object record type was not offered');
  const choice = {
    kind: 'declareLineStock',
    lineTable: target.lines,
    item: target.items[0]!.id,
    quantity: target.quantities[0]!.id,
    location: {
      on: target.locations[0]!.on,
      link: target.locations[0]!.id,
    },
    costing: 'withCost',
    costObjectLink: 'record',
  };
  const member = draftLineStock([target], choice);
  assert.equal(member.costObjectLink, 'record');
  assert.equal(
    applyChain([hostChange(), costObject, member]).status,
    'applied',
  );
  assert.throws(
    () => draftLineStock([target], { ...choice, costing: 'quantityOnly' }),
    /only when it is a cost object and stock is taken with cost/u,
  );
  const unmarked = lineStockTargets(applied([hostChange()])).find(
    (t) => t.recordType === ent('repair_order'),
  );
  assert.ok(unmarked && !unmarked.recordsCost);
  assert.throws(
    () => draftLineStock([unmarked], choice),
    /only when it is a cost object/u,
  );
});

test('the take compiles; the compiler refuses a link that is not the issue’s own record', async () => {
  const chain = [hostChange(), costObject, recorded];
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
  // As data, past Customize: another link, or a quantity-only take.
  const to = applied(chain);
  const bindings = customPermissionBindings(to as never);
  assert.equal(compileRental(to as never, bindings).status, 'compiled');
  for (const forge of [
    (b: Row) => {
      b.costObjectLink = (b.roles as Row).item;
    },
    // Another link to the same cost-object type (the journal's): only the
    // own-record rule refuses it.
    (b: Row) => {
      b.costObjectLink = rel('journal_repair_order');
    },
    (b: Row) => {
      b.costing = 'quantityOnly';
    },
  ]) {
    const forged = structuredClone(to);
    const issue = block(forged, ids.issueOperationId);
    forge(issue);
    if (issue.costing === 'quantityOnly')
      block(forged, ids.returnOperationId).costing = 'quantityOnly';
    const result = compileRental(forged as never, bindings);
    assert.equal(result.status, 'failed');
    assert.match(
      JSON.stringify(result.status === 'failed' && result.diagnostics),
      /costObjectLink/u,
    );
  }
});

test('the panel says what its margin counts and what it leaves out', () => {
  assert.equal(
    profitabilityCoverage(['journal']),
    'Margin counts manual journals only. Not in it: invoices, bills, parts taken from stock and time recorded for this record (time is not posted to the ledger).',
  );
  assert.equal(
    profitabilityCoverage(['journal', 'document', 'stock'], 2),
    'Margin counts journals, the invoice or bill lines that name this record and the cost of parts taken from stock for it. Not in it: parts taken from stock and time recorded for this record (time is not posted to the ledger). 2 part lines taken from stock for this record have no cost here: stock accounting is off, the take does not record its cost on this record, or its journal is held.',
  );
});
