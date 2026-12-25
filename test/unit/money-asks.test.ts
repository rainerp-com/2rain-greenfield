/**
 * MONEY-ASKS-1: which releases say what a record is worth, and what a void may
 * say. The figures themselves are proved on PostgreSQL (`money-asks`).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  letGoPanel,
  voidDueHtml,
  voidQuestionHtml,
  voidSaidPanel,
} from '../../apps/web/src/component-registry.js';
import { voidAnswerWords } from '../../apps/web/src/void-asks.js';
import { balanceWords } from '../../packages/canonical-model/src/charge-balance.js';
import {
  nothingToCredit,
  overOnLetGo,
} from '../../packages/canonical-model/src/let-go.js';
import {
  BillAgainArguments,
  isLetGo,
  VoidArguments,
  type VoidSaid,
} from '../../packages/canonical-model/src/open-item-void.js';
import { DOCUMENT_TAX_BINDING_VERSION } from '../../packages/canonical-model/src/document-tax.js';
import { heldWorthPlan } from '../../packages/postgres-provider/src/held-worth.js';
import {
  billAgainOperations,
  voidOf,
} from '../../packages/runtime/src/bill-again-operations.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  BILL,
  EXTRA,
  HELD,
  HIRE_STEPS,
  JOB,
  MONEY_STEPS,
  PAYMENT,
} from '../helpers/money-asks-world.js';
import { entity, field, relation, type Json } from '../helpers/proof-names.js';
import { composeSteps, initialOf } from '../helpers/three-in-one-setup.js';
import { visibleText } from '../helpers/visible-text.js';

interface Application {
  readonly artifacts: readonly {
    readonly contentHash: string;
    readonly canonicalBytesBase64: string;
  }[];
  readonly releaseRoot: string;
  readonly releaseManifest: {
    readonly projections: readonly {
      readonly familyId: string;
      readonly artifactRoot: string;
    }[];
  };
}

const released = (steps: typeof MONEY_STEPS) => {
  const file = initialOf(composeSteps(steps)).compiled as unknown as {
    readonly application?: Application;
    readonly applications?: readonly Application[];
  };
  const application = file.applications?.at(-1) ?? file.application!;
  const decode = (hash: string): Json =>
    JSON.parse(
      Buffer.from(
        application.artifacts.find((one) => one.contentHash === hash)!
          .canonicalBytesBase64,
        'base64',
      ).toString('utf8'),
    ) as Json;
  const payload = (family: string) => {
    const { artifactRoot } = application.releaseManifest.projections.find(
      (one) => one.familyId.endsWith(`.${family}`),
    )!;
    const { chunks } = decode(artifactRoot) as {
      chunks: readonly { contentHash: string }[];
    };
    return decode(chunks[0]!.contentHash);
  };
  return {
    payloads: {
      operation: payload('operation-catalog'),
      query: payload('query-catalog'),
      surface: payload('surface-manifest'),
    },
    storage: payload('storage-target') as never,
  };
};
const { payloads, storage } = released(MONEY_STEPS);
/** The release's view, with one part of it told otherwise. */
const view = (
  change: (all: typeof payloads) => void = () => undefined,
  of = payloads,
) => {
  const all = structuredClone(of);
  change(all);
  return {
    projections: Object.fromEntries(
      Object.entries(all).map(([key, value]) => [key, { payload: value }]),
    ),
  } as unknown as RequestRuntimeView;
};
const generations = (all: typeof payloads) =>
  all.surface.documentGenerations as {
    sourceEntityId: string;
    target: { kind: string; lines: Json };
  }[];

test('the worth is what is billed at an agreed amount, of the record and of what is linked to it', () => {
  const plan = heldWorthPlan(view(), storage, entity(HELD))!;
  assert.equal(plan.unknown, null);
  assert.equal(plan.heldForEntityId, entity(JOB));
  assert.deepEqual(
    plan.priced.map((one) => [
      one.sourceEntityId,
      one.linkRelationId,
      one.amountFieldId,
    ]),
    [
      [entity(JOB), null, field(`${JOB}_lines_agreed`)],
      [entity(EXTRA), relation(`${EXTRA}_job`), field(`${EXTRA}_lines_agreed`)],
    ],
  );
  assert.deepEqual(
    plan.holds.map((one) => one.entityId),
    [entity(HELD)],
  );
  for (const read of [JOB, `${JOB}_lines`, EXTRA, `${EXTRA}_lines`, HELD])
    assert.ok(plan.reads.includes(entity(read)), read);
});

test('without an agreed amount, or with work whose sum is open or taxed, nothing is compared', () => {
  const unknown = (change: (all: typeof payloads) => void) =>
    heldWorthPlan(view(change), storage, entity(HELD))!.unknown;
  assert.equal(
    unknown((all) => delete all.surface.documentGenerations),
    'noAmount',
  );
  // One button bills time beside the agreed lines: the sum is not known yet.
  assert.equal(
    unknown((all) => {
      const one = generations(all).find(
        (g) => g.sourceEntityId === entity(EXTRA),
      )!;
      Object.assign(one.target, {
        lines: {
          kind: 'time',
          rate: { kind: 'field', fieldId: field(`${EXTRA}_name`) },
          rounding: 'exact',
          detail: 'total',
          describeFieldId: field(`${BILL}_lines_item`),
        },
      });
    }),
    'open',
  );
  assert.equal(
    unknown((all) => {
      for (const { openItem } of all.operation.operations as {
        openItem?: { bindingVersion: string; item: Json; tax?: Json };
      }[])
        if (
          openItem?.bindingVersion === 'openItem.issue/v2' &&
          openItem.item.entityId === entity(BILL)
        )
          openItem.tax = {
            bindingVersion: DOCUMENT_TAX_BINDING_VERSION,
            direction: 'output',
            effect: 'charge',
            documentDateFieldId: field(`${BILL}_document_date`),
            taxTotalFieldId: field(`${BILL}_tax_total`),
          };
    }),
    'tax',
  );
});

test('where something is handed over that comes back, the money may be a security', () => {
  const hire = released(HIRE_STEPS);
  const plan = heldWorthPlan(
    view(undefined, hire.payloads),
    hire.storage,
    entity(HELD),
  )!;
  assert.equal(plan.unknown, 'comesBack');
  assert.ok(plan.priced.length, 'the hire has an agreed price all the same');
});

test('“Bill it again” is derived for a customer invoice alone, under the right of its Void', () => {
  const operations = parsePinnedOperationCatalog(
    view().projections.operation.payload,
  );
  const bill = voidOf(operations, entity(BILL))!;
  assert.ok(bill.again);
  assert.equal(
    bill.again.permissionId,
    bill.operation.permissionId,
    'another right may take a void back',
  );
  assert.equal(
    bill.again.operationId,
    `${bill.operation.operationId}.bill_again`,
  );
  for (const type of [PAYMENT, HELD])
    assert.equal(voidOf(operations, entity(type))!.again, null, type);
  assert.deepEqual(
    billAgainOperations(
      operations.map((one) => ({ ...one, lifecycle: 'retired' }) as never),
    ),
    [],
  );
});

test('the words of a void: nothing, or a reason in one visible line', () => {
  assert.ok(VoidArguments.safeParse({}).success);
  assert.ok(VoidArguments.safeParse({ reason: 'Twice' }).success);
  for (const wrong of [
    { reason: ' ' },
    { reason: 'a\nb' },
    { reason: 'a\u202eb' },
    { reason: 'x'.repeat(501) },
    { again: 'bill' },
    { reason: 'x', again: 'later' },
  ]) {
    assert.ok(!VoidArguments.safeParse(wrong).success, JSON.stringify(wrong));
  }
  assert.ok(!BillAgainArguments.safeParse({}).success);
});

test('the page: each line, their sum, and whoever may not read them is told so', () => {
  const due = {
    status: 'ready',
    currency: 'CAD',
    byHand: 1,
    lines: [
      { lineId: '1', words: '<b>Pump</b>', amount: '1182.00' },
      { lineId: '2', words: null, amount: '-0.05' },
    ],
  } as const;
  const text = visibleText(voidDueHtml(due));
  assert.match(text, /<b>Pump<\/b>\s*CAD 1,182\.00/u);
  assert.match(text, /Line 2\s*CAD -0\.05/u);
  assert.match(text, /Together\s*CAD 1,181\.95/u);
  assert.match(text, /One line was typed by hand/u);
  assert.match(
    visibleText(voidDueHtml({ status: 'notShown' })),
    /cannot be shown to you/u,
  );
  assert.doesNotMatch(
    voidQuestionHtml({
      due: { status: 'none' },
      reason: '"',
      again: null,
      problem: null,
    }),
    /radio|value="""/u,
  );
  assert.match(
    voidAnswerWords(due, 'Twice', 'notBilled'),
    /CAD 1,181\.95 is not billed again/u,
  );
  const said: VoidSaid = {
    reason: 'A favour',
    again: 'notBilled',
    by: 'Anna',
    on: '2026-03-03',
    undone: null,
  };
  assert.ok(isLetGo(said));
  const undone = { reason: 'They pay', by: null, on: '2026-03-04' };
  assert.ok(!isLetGo({ ...said, undone }));
  const panel = (input: Partial<Parameters<typeof voidSaidPanel>[0]>) =>
    voidSaidPanel({
      said,
      mayBillAgain: true,
      path: '/',
      revision: 3,
      ...input,
    });
  assert.match(panel({}), /name="voidAction"/u);
  assert.doesNotMatch(panel({ mayBillAgain: false }), /<form/u);
  assert.doesNotMatch(panel({ said: { ...said, undone } }), /<form/u);
  const one = {
    entityId: entity(BILL),
    recordId: 'r',
    number: 'B-1',
    currency: 'CAD',
    amount: '182.00',
    said,
  };
  assert.match(
    visibleText(letGoPanel([one], () => null)),
    /CAD 182\.00 on B-1\s*\. Voided by Anna on 2026-03-03: A favour/u,
  );
  assert.equal(
    letGoPanel([], () => null),
    '',
  );
  assert.match(
    visibleText(letGoPanel(null, () => null)),
    /cannot be shown to you/u,
  );
});

test('what is too much falls on lines that were let go only from the newest back', () => {
  const lines = (...all: readonly (readonly [number, boolean])[]) =>
    all.map(([cents, letGo]) => ({ cents: BigInt(cents), letGo }));
  const free = (over: number, of: ReturnType<typeof lines>) =>
    Number(overOnLetGo(BigInt(over), of));
  // Month 1 let go, month 2 invoiced: 300.00 less comes off month 2.
  assert.equal(free(30_000, lines([60_000, true], [60_000, false])), 0);
  assert.equal(free(90_000, lines([60_000, true], [60_000, false])), 30_000);
  // The other way round, all of it is nobody's to give.
  assert.equal(free(30_000, lines([60_000, false], [60_000, true])), 30_000);
  assert.equal(free(90_000, lines([60_000, false], [60_000, true])), 60_000);
  assert.equal(free(-5, lines([60_000, true])), 0);
  assert.equal(
    nothingToCredit([
      { on: '2026-05-04', by: 'Ana' },
      { on: '2026-05-04', by: 'Ana' },
    ]),
    'let go on 2026-05-04 by Ana: nothing to credit',
  );
});

test('two months of 600.00, the first let go: nothing more is owed, and nothing by hand', () => {
  const balance = {
    currency: 'CAD',
    cost: '120000',
    issued: '60000',
    byHand: '0',
    credits: [],
    invoices: [{ number: 'B-2', cents: '60000' }],
    loose: [],
    next: '0',
    goesOn: false,
    mark: 'ABCD1234',
  };
  assert.match(balanceWords(balance).words, /bill CAD 600\.00 by hand/u);
  const { kind, words } = balanceWords({
    ...balance,
    letGo: { cents: '60000', lines: [{ on: '2026-05-04', by: 'Ana' }] },
  });
  assert.equal(kind, 'even');
  assert.match(
    words,
    /CAD 600\.00 of the cost is not to be billed: its invoice was voided and let go on 2026-05-04 by Ana: nothing to credit\. Nothing more is owed\./u,
  );
});
