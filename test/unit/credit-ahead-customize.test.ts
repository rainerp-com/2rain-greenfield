/**
 * CREDIT-AHEAD-1: a rule that gives back time not used, chosen by clicking in
 * Customize and by the assistant: always with its button, on an invoice whose
 * lines a credit note takes back, and in the words the approver reads. A
 * design without it is what it was.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  normalizeApplicationPackage,
  type VersionedNormalizedApplicationPackage,
} from '@north-star/canonical-model';
import {
  renderCustomizeScreen,
  type CustomizeScreenService,
} from '../../apps/web/src/customize-screen.js';
import { documentGenerationProblem } from '../../packages/canonical-model/src/document-generation.js';
import { billingBindingProblem } from '../../packages/compiler/src/billing.js';
import {
  applyCustomizationPatches,
  CHOOSE_CUSTOMIZATION_KINDS_TOOL,
  customizationTargets,
  DRAFT_CUSTOMIZATION_TOOL,
  draftPatchFromRequest,
  renderReleaseDiff,
  type CustomizationPatch,
  type DiffDefinition,
} from '../../packages/customization/src/index.js';
import {
  UNUSED_TIME_LABEL,
  UNUSED_TIME_SENTENCE,
} from '../../packages/customization/src/unused-time-draft.js';
import { slotPauseTargets } from '../../packages/customization/src/booking-slot-pause.js';
import { slotStopTargets } from '../../packages/customization/src/booking-slot-stop.js';
import {
  AHEAD,
  AHEAD_PLAN,
  aheadPlan,
  BRINGS_INVOICE,
} from '../helpers/credit-ahead-plan.js';
import { composeHires } from '../helpers/hire-design.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app:';
const own = (kind: string, name: string) => `${NS}${kind}.custom_hires_${name}`;
/** The hires, their invoice and (or not) its credit note, before any rule. */
function before(
  credits: boolean,
  records?: { readonly downTime?: true; readonly chargeStop?: true },
) {
  const { ahead: _ahead, ...booked } = AHEAD;
  void _ahead;
  const { before: authored } = composeHires(
    [BRINGS_INVOICE, { ...booked, ...records, later: true, schedule: 'end' }],
    false,
    { credits },
  );
  const applied = applyCustomizationPatches(
    authored as never,
    [
      {
        kind: 'addRatePlanVersion',
        schemaVersion: 'v6',
        ratePlan: aheadPlan({ bound: false }),
      } as CustomizationPatch,
    ],
    undefined,
    true,
  );
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return applied.authored as Row;
}
const FORM = {
  action: 'draft',
  kind: 'bindRatePlan',
  billedType: `${NS}entity.custom_hires`,
  plan: JSON.stringify([AHEAD_PLAN, '1']),
  customer: own('relation', 'customer'),
  currency: own('field', 'currency'),
  start: own('field', 'starts_at'),
  end: own('field', 'ends_at'),
  zone: 'America/Edmonton',
  source: own('slot', 'tools'),
  timing: 'advanceUnusedBack',
  documentType: `${NS}entity.custom_hire_invoice`,
};
async function clicked(authored: Row, form: Record<string, string>) {
  const drafted: unknown[] = [];
  const service = {
    draft: (input: unknown) => {
      drafted.push(input);
      return Promise.resolve({
        canonicalDiffDigest: 'c'.repeat(64),
        patchId: '11111111-1111-4111-8111-111111111111',
        releaseId: 'r',
        releaseRoot: 'b'.repeat(64),
        renderedDigest: 'd'.repeat(64),
        renderedDiff: 'drafted',
        revisionId: 'v',
        reused: false,
        status: 'drafted',
      });
    },
    status: () =>
      Promise.resolve({
        rollbackAvailable: false,
        activeChain: [],
        activeFence: 1,
        upgrades: [],
        upgradeRefusal: null,
        activeReleaseId: 'r',
        patches: [],
      }),
    targets: () => Promise.resolve(customizationTargets(authored as never)),
  } as unknown as CustomizeScreenService;
  const url = 'http://local/?customize';
  return {
    page: (await renderCustomizeScreen(service, url, null)).html,
    answer: await renderCustomizeScreen(service, url, form).then(
      ({ html }) => html,
      (error: Error) => error.message,
    ),
    drafted,
  };
}
const goneLive = (authored: Row, members: readonly unknown[]) => {
  const applied = applyCustomizationPatches(
    authored as never,
    members as CustomizationPatch[],
    undefined,
    true,
  );
  assert.ok(applied.status === 'applied', JSON.stringify(applied));
  return normalizeApplicationPackage(
    applied.authored,
  ) as VersionedNormalizedApplicationPackage;
};

test('Customize by clicking: the choice brings the button with the rule, and the approver reads both', async () => {
  const authored = before(true);
  const { page, drafted } = await clicked(authored, FORM);
  assert.match(
    page,
    /after an early end, time that was not used is given back/u,
  );
  const [change] = drafted as { kind: string; patches: Row[] }[];
  assert.equal(change?.kind, 'changeSet');
  const [bind, button] = change!.patches as [Row, Row];
  assert.deepEqual(bind.timing, {
    time: { when: 'advance', earlyEnd: 'prorateAndRefund' },
  });
  assert.deepEqual(bind.source, {
    kind: 'bookingPossession',
    slotId: own('slot', 'tools'),
    earlyReturn: { bill: 'actualEnd' },
  });
  assert.equal(button.label, UNUSED_TIME_LABEL);
  assert.deepEqual(button.target, {
    kind: 'unusedTime',
    document: `${NS}entity.custom_hire_credit`,
    describe: `${NS}field.custom_hire_credit_lines_item`,
  });
  const after = goneLive(authored, [change]);
  assert.equal(billingBindingProblem(after as never), undefined);
  const { text } = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(authored) as unknown as DiffDefinition,
    to: after as unknown as DiffDefinition,
    storage: [],
  });
  assert.ok(text.includes(UNUSED_TIME_SENTENCE), text.slice(-3000));
  assert.match(text, /an early end gives back what was not used/u);
});

test('RHYTHM-CUSTOMER-1, by clicking: a rule in arrears that a customer can ask to be billed ahead', async () => {
  const authored = before(true);
  const { page, drafted } = await clicked(authored, {
    ...FORM,
    timing: 'arrears',
    rhythm: 'ahead',
  });
  assert.match(
    page,
    /How often it is billed follows the record, then its customer, then this rule/u,
  );
  const [change] = drafted as { patches: Row[] }[];
  const [bind, button] = change!.patches as [Row, Row];
  assert.deepEqual(bind.rhythm, { ahead: true });
  assert.equal(button.label, UNUSED_TIME_LABEL);
  const after = goneLive(authored, [change]);
  assert.equal(billingBindingProblem(after as never), undefined);
  const { text } = renderReleaseDiff({
    diff: { changes: [] } as never,
    from: normalizeApplicationPackage(authored) as unknown as DiffDefinition,
    to: after as unknown as DiffDefinition,
    storage: [],
  });
  assert.match(
    text,
    /asked in this order: the Hires, else the Customer, else the company/u,
  );
  assert.match(text, /No day is billed twice or left out/u);
  assert.match(
    text,
    /Time billed ahead counts from the agreed start, so after a late hand-over it can come to more/u,
  );
  // Without the button the same rule is refused: money nobody could give back.
  assert.match(
    String(billingBindingProblem(goneLive(authored, [bind]) as never)),
    /needs the button that drafts that credit note on the same record/u,
  );
  const plain = await clicked(before(false), { ...FORM, timing: 'arrears' });
  assert.doesNotMatch(plain.page, /can also be billed ahead/u);
});

test('the rule never goes live without its button, nor the button without the rule', async () => {
  const authored = before(true);
  const { drafted } = await clicked(authored, FORM);
  const [bind, button] = (drafted[0] as { patches: Row[] }).patches as [
    Row,
    Row,
  ];
  assert.match(
    String(billingBindingProblem(goneLive(authored, [bind]) as never)),
    /needs the button that drafts that credit note on the same record/u,
  );
  const alone = applyCustomizationPatches(
    authored as never,
    [button as unknown as CustomizationPatch],
    undefined,
    true,
  );
  assert.equal(alone.status === 'applied', false);
  assert.match(
    JSON.stringify(alone),
    /No price rule of this record bills time ahead/u,
  );
  // A rule that keeps the paid period is no reason for the button either.
  const keeps = structuredClone(
    goneLive(authored, [drafted[0]]),
  ) as unknown as {
    billingPlans: { id: string; components: { timing?: Row }[] }[];
    documentGenerations: { target: { kind: string } }[];
  };
  keeps.billingPlans.find(
    (p) => p.id === AHEAD_PLAN,
  )!.components[0]!.timing!.earlyEnd = 'keepPaidPeriod';
  assert.match(
    String(
      documentGenerationProblem(
        keeps as never,
        keeps.documentGenerations.find(
          (g) => g.target.kind === 'unusedTime',
        ) as never,
      ),
    ),
    /No price rule of this record/u,
  );
});

test('without a credit note for the invoice’s lines the choice is not offered, and is refused in words', async () => {
  const { page, answer, drafted } = await clicked(before(false), FORM);
  assert.doesNotMatch(page, /time that was not used is given back/u);
  assert.deepEqual(drafted, []);
  assert.match(answer, /Add a credit note for Hire invoice first/u);
});

test('the other choices of the form are what they were: one member, no button', async () => {
  const { drafted } = await clicked(before(true), {
    ...FORM,
    timing: 'arrears',
  });
  const [bind] = drafted as Row[];
  assert.equal(bind!.kind, 'bindRatePlan');
  assert.deepEqual(bind!.timing, { time: { when: 'arrears' } });
});

test('the assistant’s draft is the same change as the form’s', async () => {
  const authored = before(true);
  const { drafted } = await clicked(authored, FORM);
  const { schemaVersion: _version, ...choice } = (
    drafted[0] as { patches: Row[] }
  ).patches[0]!;
  void _version;
  const answers = [
    {
      tool: CHOOSE_CUSTOMIZATION_KINDS_TOOL,
      input: { kinds: ['bindRatePlan'] },
    },
    { tool: DRAFT_CUSTOMIZATION_TOOL, input: choice },
  ];
  let index = 0;
  const proposal = await draftPatchFromRequest(
    {
      modelId: 'credit-ahead-scripted',
      next: () => {
        const answer = answers[index++];
        return Promise.resolve({
          text: answer ? '' : 'no tool',
          toolCalls: answer
            ? [
                {
                  id: `c${String(index)}`,
                  input: answer.input,
                  name: answer.tool,
                },
              ]
            : [],
        });
      },
    },
    'Bill hires 28 days ahead and give back what was not used',
    customizationTargets(authored as never),
  );
  assert.equal(proposal.status, 'parsed', JSON.stringify(proposal));
  assert.deepEqual((proposal as { patch: unknown }).patch, drafted[0]);
});

test('down time and a charge that stops early stay refused beside time billed ahead, whichever comes first', async () => {
  const plain = before(true);
  const rule = (await clicked(plain, FORM)).drafted as CustomizationPatch[];
  const attempt = (authored: Row) =>
    applyCustomizationPatches(authored as never, rule, undefined, true);
  for (const [records, targets] of [
    [{ downTime: true }, slotPauseTargets],
    [{ chargeStop: true }, slotStopTargets],
  ] as const) {
    const refused = attempt(before(true, records));
    assert.notEqual(refused.status, 'applied');
    assert.match(JSON.stringify(refused), /in advance/u);
    const billed = attempt(plain);
    assert.ok(billed.status === 'applied', JSON.stringify(billed));
    const [target] = targets(billed.authored as never).filter(
      ({ slotId }) => slotId === own('slot', 'tools'),
    );
    assert.match(target?.problem ?? '', /in advance/u);
  }
});
