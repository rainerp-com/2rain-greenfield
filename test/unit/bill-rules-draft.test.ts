/**
 * STAGE-BILLS-1: the forms “What the lines of a bill are” and “When this stage
 * is reached, prepare the bill”, over the repair shop of the PostgreSQL test:
 * what they offer, what they write, what the approver reads, and what is
 * refused in words.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { projectionBinding } from '../../packages/postgres-provider/src/serving-gateways.js';
import { REQUEST_RUNTIME_PROJECTION_FAMILIES } from '../../packages/runtime/src/request-runtime-view.js';
import { billRulesSubmission } from '../../apps/web/src/customize-screen.js';
import {
  billRulesProblem,
  DOCGEN_BOUGHT_SURFACE_READER,
} from '../../packages/canonical-model/src/document-generation.js';
import type { BillRules } from '../../packages/canonical-model/src/bill-rules.js';
import {
  billRuleButtons,
  billRulesSentences,
  draftBillRules,
  draftStageBill,
  stageBillTargets,
} from '../../packages/customization/src/bill-rules-draft.js';
import { linkedStepTargets } from '../../packages/customization/src/linked-step.js';
import type { DocumentGenerationDeclaration } from '../../packages/canonical-model/src/document-generation-schema.js';
import { JOB } from '../helpers/proof-jobs.js';
import { SECTION_STEPS } from '../helpers/stage-bills-sections.js';
import { entity, field, N, relation } from '../helpers/proof-names.js';
import { COST } from '../helpers/proof2-repair-stock-steps.js';
import {
  KIND,
  kind,
  SHOP_BEFORE,
  SHOP_RULES,
} from '../helpers/stage-bills-steps.js';
import { composeSteps, initialOf } from '../helpers/three-in-one-setup.js';
import {
  BY_ERRAND,
  BY_WISH,
  FIXED,
  NOTE,
  TRIP_BEFORE,
  tripRules,
  tripSteps,
  WISH,
} from '../helpers/bought-cost-steps.js';
import {
  boughtUnread,
  differenceOf,
} from '../../packages/postgres-provider/src/bought-cost-read.js';

const authored = composeSteps(SHOP_BEFORE).authored as Record<string, never>;
const buttons = billRuleButtons(authored);
const costs = buttons.find(({ label }) => label === 'Bill costs')!;

test('it offers listed values, and an agreed total only for amounts', () => {
  assert.deepEqual(
    buttons.map(({ label, mayTotal }) => [label, mayTotal]).sort(),
    [
      ['Bill costs', true],
      // TIME-PRICE-1: for a line worked out from the hours it bills.
      ['Bill time', false],
      ['Bill what was taken', false],
    ],
  );
  assert.deepEqual(
    costs.choices.map(({ id, options }) => [id, options.length]),
    [[KIND, 4]],
  );
  assert.equal(costs.books, false, 'a job of this shop books nothing');
  assert.deepEqual(
    costs.costs
      .map(({ label }) => label)
      .filter((one) => /xpected|Came/u.test(one)),
    ['Expected', 'Came in at'],
  );
  assert.equal(costs.now, null);
});

test('the form sends back exactly the rules it shows', () => {
  const sent = billRulesSubmission(buttons, {
    billRules: costs.button,
    billChoice: KIND,
    [`is:${kind('agreed_total')}`]: 'agreed',
    [`is:${kind('extra')}`]: 'extra',
    [`is:${kind('ours')}`]: 'never',
    [`is:${kind('ordinary')}`]: '',
    differenceExpected: field(`${COST}_expected`),
    differenceActual: field(`${COST}_came_in_at`),
    differencePercent: '20',
  });
  assert.deepEqual(sent, { button: costs.button, rules: SHOP_RULES });
  assert.deepEqual(draftBillRules(buttons, sent).target, {
    kind: 'rules',
    button: costs.button,
    rules: SHOP_RULES,
  });
  // Nothing said takes all of it off.
  assert.equal(
    billRulesSubmission(buttons, { billRules: costs.button }).rules,
    null,
  );
  assert.throws(
    () =>
      billRulesSubmission(buttons, {
        billRules: costs.button,
        differenceExpected: field(`${COST}_expected`),
      }),
    /needs both amounts/u,
  );
  assert.throws(
    () => draftBillRules(buttons, { button: 'another', rules: null }),
    /Choose a listed button/u,
  );
});

const refusalOf = (rules: BillRules) => {
  const design = authored as unknown as Parameters<typeof billRulesProblem>[0];
  const button = (
    authored.documentGenerations as unknown as Parameters<
      typeof billRulesProblem
    >[1][]
  ).find((one) => one.label === 'Bill costs')!;
  return billRulesProblem(design, { ...button, rules });
};
test('what cannot be meant is refused in words', () => {
  const marks = { fieldId: KIND };
  assert.equal(refusalOf(SHOP_RULES), null);
  for (const [rules, words] of [
    [
      { marks: { ...marks, agreed: [kind('extra')], extra: [kind('extra')] } },
      /one meaning/u,
    ],
    [
      {
        marks: {
          ...marks,
          agreed: [kind('extra')],
          waits: [{ optionId: kind('extra'), until: { kind: 'back' } }],
        },
      },
      /Only an ordinary line or an extra can wait/u,
    ],
    [
      {
        marks: {
          ...marks,
          waits: [{ optionId: kind('extra'), until: { kind: 'back' } }],
        },
      },
      /books nothing, so nothing of it comes back/u,
    ],
    [{ marks: { ...marks, agreed: ['nowhere'] } }, /one meaning/u],
    [
      {
        difference: {
          expectedFieldId: field(`${COST}_expected`),
          actualFieldId: field(`${COST}_expected`),
          percent: '20',
        },
      },
      /two amounts/u,
    ],
    [{ deposit: { fieldId: field(`${COST}_expected`) } }, /billed in shares/u],
    [
      { upTo: [{ stateId: `${N}state.${JOB}_completed`, percent: '40' }] },
      /does not bill in shares/u,
    ],
  ] as const)
    assert.match(String(refusalOf(rules as BillRules)), words);
});

test('the approver reads what each mark does, and how far it reaches', () => {
  const button = (
    authored.documentGenerations as unknown as Parameters<
      typeof billRulesSentences
    >[1][]
  ).find((one) => one.label === 'Bill costs')!;
  const said = billRulesSentences(authored, {
    ...button,
    rules: SHOP_RULES,
  }).join('\n');
  assert.match(said, /“Kind” is “Agreed total” is the agreed total/u);
  assert.match(said, /by no button and no action/u);
  assert.match(said, /linked to it come beside it/u);
  assert.match(said, /also “Ordinary”, is an ordinary line/u);
  assert.match(said, /The bill never shows a cost or the percentage/u);
  assert.match(
    billRulesSentences(authored, button).join('\n'),
    /bills every line again/u,
  );
});

test('a stage writes one ordinary step for each button, and the way back', () => {
  const targets = stageBillTargets(authored);
  const edited = structuredClone(authored);
  assert.deepEqual(
    stageBillTargets(edited, linkedStepTargets(edited)),
    targets,
  );
  Object.assign(edited, { stateMachines: [] });
  assert.deepEqual(
    stageBillTargets(edited),
    [],
    'an old offer survived a design edit',
  );
  const jobs = targets.find((one) => one.entity === entity(JOB))!;
  const complete = jobs.actions.find((one) => one.action === 'Complete')!;
  assert.deepEqual(complete.bills, [
    'Bill what was taken',
    'Bill costs',
    'Bill time',
  ]);
  assert.deepEqual(
    complete.backs.map(({ action }) => action),
    ['Reopen', 'Undo complete'],
  );
  const { member, sentences } = draftStageBill(targets, {
    entity: entity(JOB),
    action: 'Complete',
    back: 'Undo complete',
  });
  const { patches } = member as unknown as {
    patches: Record<string, string>[];
  };
  assert.deepEqual(
    patches.map(({ kind: of, action, whenNothing, undoes }) => [
      of,
      action,
      whenNothing ?? undoes,
    ]),
    [
      ['addLinkedStep', 'Complete', 'goOn'],
      ['addLinkedStep', 'Complete', 'goOn'],
      ['addLinkedStep', 'Complete', 'goOn'],
      ['addLinkedStep', 'Undo complete', `${N}transition.${JOB}_complete`],
    ],
  );
  assert.match(sentences.join('\n'), /Nothing is issued and nothing is sent/u);
  assert.match(
    sentences.join('\n'),
    /an automation, an import or the assistant/u,
  );
  assert.throws(
    () =>
      draftStageBill(targets, {
        entity: entity(JOB),
        action: 'Complete',
        back: 'Cancel',
      }),
    /leads straight back/u,
  );
});

test('a deposit follows only lines whose button names its stages', () => {
  const deal = composeSteps(SECTION_STEPS).authored as Record<string, never>;
  const button = (
    deal as unknown as { documentGenerations: DocumentGenerationDeclaration[] }
  ).documentGenerations.find(({ label }) => label === 'Bill up to')!;
  assert.ok(button.gateStateIds?.length);
  assert.equal(billRulesProblem(deal as never, button), null);
  // 1,000.00 would come off the first of two sections whole.
  const anywhere = { ...button } as Record<string, unknown>;
  delete anywhere.gateStateIds;
  assert.match(
    String(billRulesProblem(deal as never, anywhere as never)),
    /Say first in which stages “Bill up to” bills/u,
  );
});

test('LAST-RULES-1: the supplier’s bill as what a line did cost', () => {
  const trips = composeSteps(TRIP_BEFORE).authored as Record<string, never>;
  const [charge] = billRuleButtons(trips);
  // Both ways round, and never a link that leads to no ordered line.
  assert.deepEqual(charge!.bought, [
    { id: relation(BY_ERRAND), label: 'Asked for as (Wishes)' },
    { id: relation(BY_WISH), label: 'Wishes by “For the errand”' },
  ]);
  assert.deepEqual(costs.bought, [], 'the shop orders nothing for a line');
  const rules = tripRules(BY_ERRAND);
  const sent = billRulesSubmission([charge!], {
    billRules: charge!.button,
    billChoice: rules.marks!.fieldId,
    [`is:${FIXED}`]: 'agreed',
    differenceExpected: rules.difference!.expectedFieldId,
    differenceActual: rules.difference!.actualFieldId,
    differenceBought: relation(BY_ERRAND),
    differencePercent: '20',
  });
  assert.deepEqual(sent.rules, rules);
  const design = trips as unknown as Parameters<typeof billRulesProblem>[0];
  const button = (
    trips.documentGenerations as unknown as DocumentGenerationDeclaration[]
  ).find((one) => one.operationId === charge!.button)!;
  assert.equal(billRulesProblem(design, { ...button, rules }), null);
  assert.match(
    String(
      billRulesProblem(design, {
        ...button,
        rules: tripRules(`${WISH}_for_the_trip`),
      }),
    ),
    /lines of an order whose cost counts/u,
  );
  // Without “Ordered cost” nothing says what an ordered line is.
  const bare = structuredClone(trips) as Record<string, unknown>;
  delete bare.orderedCosts;
  assert.match(
    String(billRulesProblem(bare as never, { ...button, rules })),
    /Say that first: “Ordered cost”/u,
  );
  const words = billRulesSentences(trips, { ...button, rules }).join('\n');
  assert.match(
    words,
    /Where “Turned out” is empty, it is what suppliers billed for what is linked to the line by “Asked for as”/u,
  );
  assert.match(words, /A figure a person typed counts instead/u);
  assert.doesNotMatch(
    billRulesSentences(trips, { ...button, rules: tripRules() }).join('\n'),
    /suppliers/u,
  );
});

test('LAST-RULES-1: only a release that reads suppliers’ bills needs it', () => {
  // BUTTON-ACTS-2: the buttons that come with invoices need a later reader of
  // their own, which would hide this one.
  const withoutButtons = (design: Record<string, unknown>) => {
    for (const surface of design.surfaces as { popupActions?: unknown }[])
      delete surface.popupActions;
  };
  const needsIt = (by?: string) =>
    JSON.stringify(
      initialOf(composeSteps(tripSteps(by)), withoutButtons).compiled,
    ).includes(`"minimumVersion":${String(DOCGEN_BOUGHT_SURFACE_READER)}`);
  assert.equal(needsIt(), false);
  assert.equal(needsIt(BY_ERRAND), true);
});

test('LAST-RULES-1: whose figure counts, and what is owed by it', () => {
  const line = {
    price: 14_400n,
    expected: 12_000n,
    typed: null,
    bought: {
      cents: 13_500n,
      currency: 'CAD',
      toCome: 0n,
      mayCome: false,
      passedOver: false,
    },
    agreed: false,
    currency: 'CAD',
  } as const;
  const rule = tripRules(BY_ERRAND).difference!;
  const of = (more: object) => {
    const { owed, why } = differenceOf(rule, { ...line, ...more });
    return [owed, why ?? null];
  };
  assert.deepEqual(of({}), [1_800n, null]);
  assert.deepEqual(of({ typed: 13_000n }), [1_200n, 'typed']);
  // The same figure typed: nothing to say. 0.00 is a figure too.
  assert.deepEqual(of({ typed: 13_500n }), [1_800n, null]);
  assert.deepEqual(of({ typed: 0n }), [-14_400n, 'typed']);
  assert.deepEqual(of({ bought: undefined }), [null, null]);
  assert.deepEqual(of({ bought: { byHand: 'shared', passedOver: false } }), [
    null,
    'shared',
  ]);
  assert.deepEqual(of({ currency: 'USD' }), [null, 'currency']);
  assert.deepEqual(of({ bought: { byHand: 'unit', passedOver: false } }), [
    null,
    'unit',
  ]);
  assert.deepEqual(of({ bought: { nothing: true, passedOver: true } }), [
    null,
    null,
  ]);
  assert.deepEqual(of({ agreed: true }), [null, null]);
  assert.deepEqual(of({ price: 15_000n }), [null, null]);
});

test('LAST-RULES-1: a list one sees only one’s own records of is not read', async () => {
  const { compiled } = parseCompiledApplication(
    initialOf(composeSteps(tripSteps(BY_ERRAND))).compiled,
  ).application;
  const of = (family: string) => projectionBinding(compiled, family);
  const view = {
    projections: {
      operation: of(PROJECTION_FAMILY_IDS.operationCatalog),
      query: {
        ...of(PROJECTION_FAMILY_IDS.queryCatalog),
        familyId: REQUEST_RUNTIME_PROJECTION_FAMILIES.query,
        payloadSchemaVersion: 'northstar.query-catalog-payload/v0-provisional',
      },
    },
  };
  const types = [NOTE, `${NOTE}_lines`, WISH].map((one) => entity(one));
  const get = (type: string) => `${type.replace(':entity.', ':query.')}_get`;
  const unread = (own: string | null, denied: string | null) =>
    boughtUnread(
      view as never,
      {
        previewEligibility: (_: unknown, queryId: string) =>
          Promise.resolve(queryId === denied ? 'ineligible' : 'eligible'),
        previewOwnRecordsOnly: (_: unknown, queryId: string) =>
          Promise.resolve(queryId === own),
      } as never,
      'a company',
      types,
    );
  assert.deepEqual(await unread(null, null), []);
  assert.deepEqual(await unread(get(types[0]!), null), [types[0]]);
  assert.deepEqual(await unread(null, get(types[2]!)), [types[2]]);
});
