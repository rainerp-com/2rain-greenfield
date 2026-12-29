/**
 * IMPORT-FILE-1: which lists take a file of records, as Customize, the
 * compiler and the drafter see it. Without the part a design is what it was.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  bindFileImports,
  FILE_IMPORT_OPERATION_READER,
  fileImportProblem,
  fileImportRefusal,
} from '../../packages/canonical-model/src/file-import.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  fileImportKind,
  fileImportOffers,
  fileImportSentences,
} from '../../packages/customization/src/change-kinds/declare-file-import.js';
import * as customization from '../../packages/customization/src/index.js';
import {
  applyChain,
  authoredWith,
  LINES,
  NS,
  ORDER,
  orderTypes,
  PLAIN,
} from '../helpers/change-history-fixture.js';

type Json = Record<string, unknown>;
const takes = (entity: string, take = true): Json => ({
  kind: 'declareFileImport',
  entity,
  take,
});
const PARTY = `${NS}:entity.party`;
const refused = (...chain: Json[]) => {
  const outcome = applyChain([...orderTypes(), ...chain]);
  assert.equal(
    outcome.status,
    'refused',
    JSON.stringify(outcome).slice(0, 200),
  );
  return outcome as { code: string; message: string };
};

test('a list takes a file and stops again, and leaves no trace', () => {
  const before = authoredWith(orderTypes());
  const on = authoredWith([...orderTypes(), takes(PLAIN)]);
  assert.deepEqual(on.fileImports, [{ entityId: PLAIN }]);
  const rest = { ...on };
  delete rest.fileImports;
  assert.deepEqual(rest, before, 'no permission, action or field is written');
  assert.deepEqual(
    authoredWith([...orderTypes(), takes(PLAIN), takes(PLAIN, false)]),
    before,
  );
  const floors = (source: Json) =>
    postingOperationReaderFloors(
      normalizeApplicationPackage(structuredClone(source) as never) as never,
    );
  assert.ok(!floors(before).includes(FILE_IMPORT_OPERATION_READER));
  assert.equal(Math.max(...floors(on)), FILE_IMPORT_OPERATION_READER);
});

test('lines, papers, stock and the books are not offered, in words', () => {
  assert.match(refused(takes(PLAIN), takes(PLAIN)).message, /already takes/u);
  assert.match(refused(takes(PLAIN, false)).message, /does not take/u);
  const lines = refused(takes(LINES));
  assert.equal(lines.code, 'CUSTOMIZE_FILE_IMPORT_INVALID');
  assert.match(lines.message, /lines of another record/u);
  for (const name of [
    'sales_order',
    'customer_invoice',
    'stock_count',
    'inventory_transaction',
    'bookkeeping_draft',
    'vendor_bill',
    'legal_entity',
  ])
    assert.match(
      refused(takes(`${NS}:entity.${name}`)).message,
      /issued, signed, posted or counted/u,
      name,
    );
  // An owner's own type is judged by what its design says it does.
  const base = authoredWith(orderTypes());
  assert.equal(fileImportRefusal(base, ORDER), null);
  assert.match(
    fileImportRefusal({ ...base, openItems: [{ entityId: ORDER }] }, ORDER) ??
      '',
    /issued/u,
  );
  // BATCH-281: a type that a stage bills, by the marks of its lines
  // (STAGE-BILLS-1), is not offered; one with an ordinary button is.
  const button = { sourceEntityId: ORDER, target: { kind: 'bill' } };
  assert.equal(
    fileImportRefusal({ ...base, documentGenerations: [button] }, ORDER),
    null,
  );
  assert.match(
    fileImportRefusal(
      { ...base, documentGenerations: [{ ...button, rules: { upTo: [] } }] },
      ORDER,
    ) ?? '',
    /issued/u,
  );
  // A type that only is named by a bill stays a list.
  assert.equal(
    fileImportRefusal(
      { ...base, openItems: [{ entityId: ORDER, counterparty: PLAIN }] },
      PLAIN,
    ),
    null,
  );
  const offered = fileImportOffers(base).map((one) => one.entityId);
  for (const entity of ['party', 'item', 'location'].map(
    (name) => `${NS}:entity.${name}`,
  ))
    assert.ok(offered.includes(entity), entity);
  assert.ok(offered.includes(PLAIN));
  assert.ok(!offered.includes(LINES));
  assert.ok(!offered.includes(`${NS}:entity.sales_order`));
  // The compiler asks the same question of a design written by hand.
  const forged = { ...base, fileImports: [{ entityId: LINES }] };
  assert.equal(fileImportProblem(forged)?.entityId, LINES);
});

test('a file of customers or suppliers says which they are', () => {
  const [party] = bindFileImports(authoredWith([takes(PARTY)]));
  assert.equal(party?.permissionId, `${NS}:permission.party_read`);
  assert.deepEqual(
    party?.companion?.kinds.map(({ label }) => label).slice(0, 2),
    ['Supplier', 'Customer'],
  );
  const [plain] = bindFileImports(
    authoredWith([...orderTypes(), takes(PLAIN)]),
  );
  assert.equal(plain?.companion, undefined);
});

test('the approver reads who may use it and what it never does', () => {
  const from = authoredWith(orderTypes());
  const to = authoredWith([...orderTypes(), takes(PLAIN)]);
  const [sentence, ...more] = fileImportSentences(from, to);
  assert.deepEqual(more, []);
  assert.match(sentence!, /whoever may add one of them by hand/u);
  assert.match(sentence!, /take an import back/u);
  assert.match(sentence!, /Nothing is posted, issued, signed or sent/u);
  assert.match(fileImportSentences(to, from)[0]!, /no longer takes/u);
  assert.deepEqual(fileImportSentences(to, to), []);
});

test('the form and the drafter give the same change', async () => {
  const targets = customization.customizationTargets(
    normalizeApplicationPackage(
      structuredClone(authoredWith(orderTypes())) as never,
    ) as never,
  );
  const offer = customization
    .changeKindOffers(fileImportKind, targets)
    .find((one) => (one as { entityId: string }).entityId === PLAIN);
  assert.ok(offer);
  const input = customization.changeKindFormInput(fileImportKind, offer, {});
  const [built] = customization.changeKindMembers(
    fileImportKind,
    input,
    targets,
  );
  assert.deepEqual(built, takes(PLAIN), 'an empty form says more than before');
  let asked = 0;
  const answers = [
    {
      name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['declareFileImport'] },
    },
    { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
  ];
  const result = await customization.draftPatchFromRequest(
    {
      modelId: 'declare-file-import',
      next() {
        const answer = answers[asked++];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
        });
      },
    },
    'Let the list of plain records take a file',
    targets,
    { maximumRepairs: 0 },
  );
  assert.ok(
    'status' in result && result.status === 'parsed',
    JSON.stringify(result).slice(0, 400),
  );
  assert.deepEqual(result.patch, built);
});
