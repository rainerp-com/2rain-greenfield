/**
 * APPROVAL-COMPOSES-1: a record an owner built with a staff approval on one
 * of its moves can also take, hold and put back stock through the same
 * "Lines take stock" change (`declareLineStock`). The approval is a gate on
 * a generic move, not a second mover of the lifecycle, so apply no longer
 * refuses the pair, in either order. The widening is one optional key,
 * `take.inStates`: the steps in which Take works, and which the record
 * cannot leave while a slip waits. The visual builder and the AI drafter
 * propose it from one catalog.
 *
 * A repair order and a customer return are test cases only (rule 17).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import {
  lineStockSubmission,
  lineStockTakeInChoices,
} from '../../apps/web/src/customize-screen.js';
import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import {
  LINE_STOCK_TAKE_IN_OPERATION_READER,
  lineStockDeclarationProblem,
} from '../../packages/canonical-model/src/line-stock.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { guardableMachineIds } from '../../packages/compiler/src/workflows.js';
import { LINE_STOCK_SENTENCES } from '../../packages/customization/src/apply/line-stock.js';
import {
  compileCustomizationCandidate,
  parseCustomizationPatch,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  draftLineStock,
  lineStockTakeInSentence,
  lineStockTargets,
} from '../../packages/customization/src/line-stock-draft.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  NS,
  applyChain,
  base,
  ent,
  fld,
  hostChange,
  lineStockMember,
  rel,
  type Authored,
} from '../helpers/line-stock-fixture.js';

type Row = Record<string, unknown>;
const id = (kind: string, local: string) => `${NS}:${kind}.custom_${local}`;
const state = (local: string) => id('state', `repair_order_${local}`);
const move = (label: string) => id('operation', `repair_order_action_${label}`);
const PARTS_USED = state('parts_used');
const DONE = state('done');
const APPROVE = {
  kind: 'requireApproval',
  entity: ent('repair_order'),
  action: 'Parts used',
};
const TAKE_IN = { take: { when: 'button', inStates: [PARTS_USED, DONE] } };

function applied(chain: readonly unknown[]): Authored {
  const result = applyChain(chain);
  assert.equal(
    result.status,
    'applied',
    JSON.stringify(result.status === 'applied' ? null : result),
  );
  return (result as { authored: Authored }).authored;
}
const refusal = (chain: readonly unknown[]) => {
  const result = applyChain(chain);
  return result.status === 'refused'
    ? `${result.code}: ${result.message}`
    : result.status;
};
const rows = (a: Authored, key: string) => (a[key] ?? []) as Row[];
const takeOf = (a: Authored, local = 'repair_order_lines_stock_draft_take') =>
  rows(a, 'operations').find(
    (o) => o.operationId === id('operation', local),
  ) as Row & { lineStock: { host: Row } };

const authoredPath = resolve('apps/web/release/app.authored.json');
const tip = parseCompiledApplication(
  JSON.parse(
    readFileSync(resolve('apps/web/release/app.compiled.json'), 'utf8'),
  ) as unknown,
).application;
const compiled = (chain: readonly unknown[]) => {
  const result = compileCustomizationCandidate({
    acknowledgement: readUnboundPermissionAcknowledgementFor(
      authoredPath,
      'northstar.app:package.application',
    ),
    base: base(),
    chain: chain.map((c) => {
      const parsed = parseCustomizationPatch(c);
      assert.equal(parsed.status, 'parsed', JSON.stringify(parsed));
      return (parsed as { patch: CustomizationPatch }).patch;
    }),
    parent: tip,
    sandbox: {
      kind: 'processIsolatedCompile',
      heapLimitBytes: 2 * 1024 * 1024 * 1024,
      wallClockLimitMilliseconds: 120_000,
    },
  });
  return result.status === 'rejected'
    ? JSON.stringify(result.diagnostics)
    : 'compiled';
};

/** A customer return an owner builds: staff approve it, then it is received. */
const customerReturn = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Customer return',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'addLink',
      entity: ent('customer_return'),
      label: 'Return to',
      target: `${NS}:entity.location`,
    },
    {
      kind: 'addLineTable',
      entity: ent('customer_return'),
      label: 'Lines',
      fields: [{ label: 'Quantity', type: 'decimal', scale: 3 }],
    },
    {
      kind: 'addLink',
      entity: ent('customer_return_lines'),
      label: 'Item',
      target: `${NS}:entity.item`,
    },
    {
      kind: 'declareLifecycle',
      entity: ent('customer_return'),
      initial: 'Requested',
      states: [
        { label: 'Requested' },
        { label: 'Approved' },
        { label: 'Received', role: 'success' },
        { label: 'Rejected', role: 'blocked' },
      ],
      transitions: [
        { label: 'Approve', from: 'Requested', to: 'Approved' },
        { label: 'Reject', from: 'Requested', to: 'Rejected' },
        { label: 'Receive', from: 'Approved', to: 'Received' },
      ],
    },
    {
      kind: 'requireApproval',
      entity: ent('customer_return'),
      action: 'Approve',
    },
  ],
};
const returnStock = {
  kind: 'declareLineStock',
  schemaVersion: 'v6',
  recordType: ent('customer_return'),
  lines: rel('customer_return_lines_parent'),
  noun: 'goods',
  item: rel('customer_return_lines_item'),
  quantity: fld('customer_return_lines_quantity'),
  location: { on: 'header', link: rel('customer_return_return_to') },
  take: {
    when: 'button',
    inStates: [id('state', 'customer_return_approved')],
  },
  costing: 'quantityOnly',
};

test('two owner-built records with a staff approval take stock and compile, in either order', () => {
  // The repair order: approval first, then stock with take states and a hold.
  const first = [
    hostChange(),
    APPROVE,
    lineStockMember(
      { noun: 'parts' },
      { ...TAKE_IN, hold: { on: [move('parts_used')] } },
    ),
  ];
  const a = applied(first);
  assert.deepEqual(takeOf(a).lineStock.host.takeIn, {
    field: `${NS}:derived_state_field.machine.custom_repair_order`,
    states: [PARTS_USED, DONE],
    // Every move that ends outside Parts used / Done, reopen excepted
    // (Reopen already refuses while a slip waits).
    leaveMoves: [move('cancel'), move('invoice')].sort(),
  });
  assert.equal(
    lineStockDeclarationProblem(a, guardableMachineIds(a as never)),
    null,
  );
  assert.ok(
    postingOperationReaderFloors(a).includes(
      LINE_STOCK_TAKE_IN_OPERATION_READER,
    ),
  );
  assert.equal(compiled(first), 'compiled');
  // Stock first, then the approval: the same composition.
  assert.equal(
    compiled([
      hostChange(),
      lineStockMember({ noun: 'parts' }, TAKE_IN),
      APPROVE,
    ]),
    'compiled',
  );
  // The customer return: a second, unrelated owner-built record.
  assert.equal(compiled([customerReturn, returnStock]), 'compiled');
  // Without take states the binding carries none and asks for no new rung.
  const plain = applied([
    hostChange(),
    APPROVE,
    lineStockMember({ noun: 'parts' }),
  ]);
  assert.equal(takeOf(plain).lineStock.host.takeIn, undefined);
  assert.ok(
    !postingOperationReaderFloors(plain).includes(
      LINE_STOCK_TAKE_IN_OPERATION_READER,
    ),
  );
});

test('a posting block still refuses: only an approval stopped being a mover', () => {
  // The L11 sentence stays for a record another block moves (C16 unchanged).
  assert.match(
    LINE_STOCK_SENTENCES.unguardable('Repair order', 'Post'),
    /also moved by Post/u,
  );
});

test('take states must be states of the record own lifecycle', () => {
  const code = 'CUSTOMIZE_LINE_STOCK_INVALID: ';
  const sentence = LINE_STOCK_SENTENCES.takeIn('Repair order');
  for (const inStates of [
    [id('state', 'customer_return_approved')],
    [PARTS_USED, PARTS_USED],
  ])
    assert.equal(
      refusal([
        hostChange(),
        lineStockMember(
          { noun: 'parts' },
          { take: { when: 'button', inStates } },
        ),
      ]),
      code + sentence,
      JSON.stringify(inStates),
    );
  assert.equal(
    refusal([
      hostChange({ lifecycle: false }),
      lineStockMember({ noun: 'parts' }, TAKE_IN),
    ]),
    code + sentence,
  );
});

test('the declaration check refuses take states whose leave moves, field or states drift', () => {
  const a = applied([
    hostChange(),
    APPROVE,
    lineStockMember({ noun: 'parts' }, TAKE_IN),
  ]);
  const broken = (change: (takeIn: Row) => void) => {
    const copy = structuredClone(a);
    change(takeOf(copy).lineStock.host.takeIn as Row);
    return lineStockDeclarationProblem(copy, guardableMachineIds(copy as never))
      ?.reason;
  };
  // A leave move dropped would let the record leave while a slip waits.
  assert.equal(
    broken((t) => {
      t.leaveMoves = [move('invoice')];
    }),
    'lineStock.takeIn',
  );
  assert.equal(
    broken((t) => {
      t.field = `${NS}:derived_state_field.machine.custom_other`;
    }),
    'lineStock.takeIn',
  );
  assert.equal(
    broken((t) => {
      t.states = [PARTS_USED, id('state', 'other_open')];
    }),
    'lineStock.takeIn',
  );
});

test('the AI drafter and the visual builder propose the same take states from one catalog', () => {
  const host = applied([hostChange(), APPROVE]);
  const [target] = lineStockTargets(host);
  assert.ok(target, 'a record with an approval is listed for line stock');
  const approved = Object.fromEntries(
    target.states.map((s) => [s.id, s.approved]),
  );
  assert.equal(approved[PARTS_USED], true);
  assert.equal(approved[DONE], false);
  const choice = {
    kind: 'declareLineStock',
    lineTable: rel('repair_order_lines_parent'),
    noun: 'parts',
    item: rel('repair_order_lines_item'),
    quantity: fld('repair_order_lines_qty'),
    location: { on: 'header', link: rel('repair_order_take_from') },
    takeIn: [PARTS_USED, DONE],
  };
  const drafted = draftLineStock([target], choice);
  assert.deepEqual(drafted, lineStockMember({ noun: 'parts' }, TAKE_IN));
  assert.match(
    lineStockTakeInSentence(target, choice.takeIn),
    /only while the Repair order is Parts used or Done.*needs an approval/u,
  );
  assert.throws(
    () =>
      draftLineStock([target], {
        ...choice,
        takeIn: [id('state', 'other_open')],
      }),
    /Choose when the button can take stock/u,
  );
  // The screen form: one box per state, the approved one marked; ticking
  // boxes posts the same choice the drafter takes.
  const form = lineStockTakeInChoices(target);
  assert.match(form, /Parts used \(after approval\)/u);
  assert.match(
    form,
    new RegExp(`name="take_in:${DONE.replaceAll('.', '\\.')}"`, 'u'),
  );
  const posted = lineStockSubmission({
    lines: choice.lineTable,
    noun: 'parts',
    item: choice.item,
    quantity: choice.quantity,
    location: `header ${choice.location.link}`,
    [`take_in:${PARTS_USED}`]: '1',
    [`take_in:${DONE}`]: '1',
  });
  assert.deepEqual(
    draftLineStock([target], posted),
    lineStockMember(
      { noun: 'parts' },
      // The form posts its boxes in a stable order.
      { take: { when: 'button', inStates: [DONE, PARTS_USED] } },
    ),
  );
});
