/**
 * PROOF-2, SCENARIOS-REPAIR.md: what no change of Customize sets up, each with
 * the words it is refused in. No database; the cure turns an answer over.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import {
  draftSettlement,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  LINE_CREDIT_LEFT_OUT,
  openDocument,
} from '../../packages/customization/src/linked-document-draft.js';
import {
  draftTimeClockRules,
  draftTimeEntries,
  RECOMMENDED_TIME_CLOCK_RULES,
  type TimeClockRulesChoices,
} from '../../packages/customization/src/time-clock.js';
import { CREDIT_INVOICE_LINES } from '../../packages/canonical-model/src/record-members.js';
import { MACHINE, oneThing } from './proof2-repair-records.js';
import {
  billsOnComplete,
  taxed,
  TAXED,
  voidReason,
  withTax,
} from './proof2-repair-stock-steps.js';
import { JOB_STEPS } from './proof-jobs.js';
import { entity, field, relation, type Json } from './proof-names.js';
import { rule } from './proof-hire-stock-steps.js';
import {
  composeSteps,
  initialOf,
  link,
  normalized,
  recordType,
  set,
  tryStepsOn,
  type Step,
} from './three-in-one-setup.js';

const shipped = () =>
  JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Json;
const jobs = JOB_STEPS.slice(
  0,
  JOB_STEPS.findIndex(({ name }) => name === 'Pay rates'),
);
/** Why the last step is refused, after the others went through. */
function refusal(steps: readonly Step[], last: Step) {
  const { failed } = tryStepsOn(shipped(), [...steps, last]);
  assert.deepEqual(
    failed.map(({ name }) => name),
    [last.name],
  );
  return failed[0]!.why;
}
const machines: Step = {
  name: 'Machines',
  draft: () =>
    set([
      recordType(
        'Machines',
        ['Number', 'Serial', 'Second serial', 'Plate', 'Make and model'].map(
          (label) => ({ label, type: 'text' }),
        ),
      ),
      link(entity(MACHINE), 'Customer', entity('party'), false),
      link(entity(MACHINE), 'Old customer', entity('party'), false),
    ]),
};
/** The rule of the compiled application that a design breaks. */
const broken = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    const { diagnostics, message } = error as Error & { diagnostics?: unknown };
    return JSON.stringify(diagnostics ?? message);
  }
  return 'accepted';
};

/** S3, cured by SMALL-GAPS-271: one of four texts that may be empty is asked;
 * with the Number, which is always filled in, the rule would refuse nothing,
 * and it is refused by that field's name. */
export function oneOfSeveral() {
  assert.equal(
    broken(() => initialOf(composeSteps([machines, oneThing(5, 1)]))),
    'accepted',
  );
  assert.match(
    broken(() => initialOf(composeSteps([machines, oneThing(2)]))),
    /“Number” must always be filled in, so this rule would never refuse anything\. Leave it out of the rule\./u,
  );
}
/** S5: a link is no value a condition compares. Two links are compared by a rule
 * on an action, also at every save (SMALL-GAPS-275, `links-agree`). */
export function twoLinks() {
  const through = (one: string) => ({
    schemaVersion: 'v6',
    kind: 'path',
    relationIds: [relation(`${MACHINE}_${one}`)],
    fieldId: field('party_number'),
  });
  const same = rule(
    'same_customer',
    MACHINE,
    ['create', 'update'],
    'number',
    'Not theirs.',
    {
      schemaVersion: 'v6',
      kind: 'comparison',
      operator: 'equal',
      left: through('customer'),
      right: through('old_customer'),
    },
  );
  assert.match(
    broken(() => normalized(composeSteps([machines, same]).authored)),
    /Compare a supported field on this record with a typed value\./u,
  );
}
/** S19: a link to a customer ends within a day. */
export function aDayAtMost() {
  const parsed = parseCustomizationPatch({
    kind: 'declareCustomerLink',
    maximumLifetimeHours: 21 * 24,
  });
  assert.notEqual(parsed.status, 'parsed');
  assert.match(JSON.stringify(parsed), /maximumLifetimeHours/u);
}
/** S2 e, S22, S24: one clock a person, and nobody corrects it. */
export function clockRules() {
  const days: Step = {
    name: 'Working days',
    draft: () =>
      recordType('Working days', [
        { label: 'Name', type: 'text', required: true },
      ]),
  };
  const clocked: Step = {
    name: 'Clocked',
    draft: (authored) => ({
      kind: 'changeSet',
      patches: [
        ...draftTimeEntries(authored as never, {
          entityId: entity('custom_working_days'),
        }),
      ],
    }),
  };
  const says = (more: Partial<TimeClockRulesChoices>) =>
    broken(() =>
      initialOf(
        composeSteps([
          days,
          clocked,
          {
            name: 'Time rules',
            draft: () =>
              draftTimeClockRules('northstar.app', {
                ...RECOMMENDED_TIME_CLOCK_RULES,
                ...more,
              }),
          },
        ]),
      ),
    );
  assert.match(
    says({ overlap: 'allow' }),
    /Moving people between jobs is not available yet\./u,
  );
  assert.match(
    says({ selfCorrect: 'ownUnapproved' }),
    /Correcting your own time is not available yet\./u,
  );
}
/** S2 h, cured by CREDIT-LINE-ACCOUNT-1: a credit "line by line" also where
 * the lines choose between two accounts; where they name a job it is refused. */
export function lineCredit() {
  const offer = (steps: readonly Step[]) =>
    draftSettlement(composeSteps(steps).authored, 'Credit notes', {
      target: entity(TAXED),
      applicationLabel: 'Credit uses',
      prefix: 'CN',
      creditRole: CREDIT_INVOICE_LINES,
    });
  const accounts: Step = {
    name: 'A bill of two accounts',
    draft: () => {
      const patches = openDocument(
        entity(TAXED),
        'Taxed bill',
        entity('party'),
        'TB',
      ) as unknown as Json[];
      return set([
        ...patches.slice(0, -1),
        {
          ...patches.at(-1),
          allowedRoleIds: [
            'northstar.ledger:role.other_income',
            'northstar.ledger:role.revenue',
          ],
          lineChoosesAccount: true,
        },
      ]);
    },
  };
  assert.ok(offer([taxed]), 'one account and no tax: it is offered');
  // S2 g is cured (`proof2-cured`): with tax it is offered as well.
  assert.ok(offer([taxed, withTax]), 'one account and tax: it is offered');
  assert.ok(offer([accounts]), 'two accounts: it is offered');
  assert.match(
    LINE_CREDIT_LEFT_OUT,
    /each lowers the account its own line was billed to\. It is not possible where lines name a job/u,
  );
}
/** S37, S38: what billing and Void do not take. */
export function noStep() {
  const done = JOB_STEPS.find(({ name }) => /^A job is completed/u.test(name))!;
  const { authored } = composeSteps([...jobs, done]);
  assert.throws(
    () => billsOnComplete.draft(authored),
    /“Bill what was taken” cannot be a step\. Billing what was taken or clocked, crediting, and collecting records onto an invoice cannot be a step yet\. Use their own button\./u,
  );
  assert.match(
    refusal(jobs, voidReason),
    /\\?"Void\\?" on Job invoice is moved by the system, so it cannot wait for other records\./u,
  );
}
