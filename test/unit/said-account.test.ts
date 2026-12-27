import assert from 'node:assert/strict';
import test from 'node:test';

import { patchFromForm } from '../../apps/web/src/customize-screen.js';
import {
  accountsAsked,
  lineAccountAsked,
  lineAccountSentence,
  lineAccountsMissing,
  type LineAccountOffer,
} from '../../packages/canonical-model/src/said-account.js';
import {
  declaresLineAccounts,
  LINE_ACCOUNT_OPERATION_READER,
} from '../../packages/canonical-model/src/open-item.js';
import { postingOperationReaderFloors } from '../../packages/canonical-model/src/document-posting-engines.js';
import { startingValueOffers } from '../../packages/customization/src/starting-value-offers.js';
import * as customization from '../../packages/customization/src/index.js';
import { openItemAuthored } from '../helpers/open-item-fixture.js';

// BILL-ACCOUNT-1, without a database: the part in Customize and its words.
const NOTE = 'northstar.app:entity.custom_fee_note';
const RECEIPT = 'northstar.app:entity.custom_receipt';
const role = (name: string) => `northstar.ledger:role.${name}`;
const offer = (
  code: string,
  kind = 'expense',
  usual = false,
): LineAccountOffer => ({
  accountId: code,
  code,
  label: `Name ${code}`,
  roleId: role(kind),
  usual,
});
type Authored = ReturnType<typeof openItemAuthored>['authored'];
const apply = (authored: Authored, patch: unknown) =>
  customization.applyCustomizationPatches(structuredClone(authored), [
    customization.CustomizationPatchSchema.parse(patch),
  ]);
const choice = {
  kind: 'declareOpenItemPosting',
  entity: NOTE,
  defaultRoleId: role('revenue'),
  allowedRoleIds: [role('other_income'), role('revenue')],
  lineChoosesAccount: true,
  lineAccounts: true,
};
const { authored: posting } = openItemAuthored({ posting: true });
const ruleOf = (authored: Authored) =>
  authored.openItemPostings.find(
    (rule: { openItemEntityId: string }) => rule.openItemEntityId === NOTE,
  );

test('a type that posts already gets the account of its lines and nothing else', () => {
  const done = apply(posting, choice);
  assert.ok(done.status === 'applied', JSON.stringify(done));
  const after = done.authored as Authored;
  const before = ruleOf(posting);
  assert.deepEqual(ruleOf(after), {
    ...before,
    counterRole: {
      ...before.counterRole,
      lineAccountFieldId:
        'northstar.app:field.custom_fee_note_lines_account_number',
    },
  });
  assert.equal(declaresLineAccounts(posting), false);
  assert.equal(declaresLineAccounts(after), true);
  assert.ok(
    postingOperationReaderFloors(after).includes(LINE_ACCOUNT_OPERATION_READER),
    'an older program would open it',
  );
  const again = apply(after, choice);
  assert.equal(again.status, 'refused');
  assert.match(JSON.stringify(again), /say their account already/u);
});

test('it is refused with other roles, with another part beside it, and without lines', () => {
  for (const [other, words] of [
    [{ defaultRoleId: role('other_income') }, /with other roles/u],
    [
      { allowedRoleIds: [role('revenue')], lineChoosesAccount: false },
      /with other roles/u,
    ],
    [{ recognizeOverTime: 'periods' }, /Only the account of each line/u],
    [
      {
        entity: RECEIPT,
        defaultRoleId: role('undeposited_funds'),
        allowedRoleIds: [role('undeposited_funds')],
        lineChoosesAccount: false,
      },
      /Only lines a person enters/u,
    ],
  ] as const) {
    const refused = apply(posting, { ...choice, ...other });
    assert.equal(refused.status, 'refused', JSON.stringify(other));
    assert.match(JSON.stringify(refused), words);
  }
});

test('the form of a posting type sends exactly its roles, and is gone afterwards', () => {
  const offered = (authored: Authored) =>
    customization
      .customizationTargets(authored as never)
      .lineAccountTargets?.find((t) => t.entityId === NOTE);
  assert.deepEqual(offered(posting), {
    entityId: NOTE,
    label: 'Fee note',
    defaultRoleId: role('revenue'),
    roleIds: [role('other_income'), role('revenue')],
    chosen: true,
  });
  const sent = patchFromForm({
    kind: 'declareOpenItemPosting',
    entity: NOTE,
    defaultRoleId: role('revenue'),
    lineChoosesAccount: 'on',
    [`role:${role('other_income')}`]: 'on',
    [`role:${role('revenue')}`]: 'on',
    lineAccounts: 'on',
  });
  const done = apply(posting, sent);
  assert.ok(done.status === 'applied', JSON.stringify(done));
  assert.equal(offered(done.authored as Authored), undefined);
});

test('the approver reads what changes; of a bill’s lines only the account may start from a linked record', () => {
  const party = openItemAuthored({ posting: true }).authored;
  const done = customization.applyCustomizationPatches(party, [
    customization.CustomizationPatchSchema.parse(choice),
    customization.CustomizationPatchSchema.parse({
      kind: 'addField',
      entity: 'northstar.app:entity.custom_account',
      field: { type: 'text', label: 'Usual account' },
    }),
  ]);
  assert.ok(done.status === 'applied', JSON.stringify(done));
  const after = done.authored as Authored;
  const lines = `${NOTE}_lines`;
  const offers = startingValueOffers(after).filter(
    ({ entityId }) => entityId === lines,
  );
  assert.deepEqual(
    offers.map(({ fieldId }) => fieldId),
    ['northstar.app:field.custom_fee_note_lines_account_number'],
    'another field of an invoice line starts by itself',
  );
  assert.ok(
    offers[0]!.sources.some(({ value }) =>
      value.endsWith('field.custom_account_usual_account'),
    ),
  );
  const text = customization.renderReleaseDiff({
    from: posting as never,
    to: after as never,
    diff: { changes: [] } as never,
    storage: [],
  }).text;
  assert.match(
    text,
    /Each line of Fee note can say in "Account number" which account it goes to, .*\(Other income, Revenue\).*Documents issued already keep their entries\./u,
  );
});

test('a line is asked only where a silent one would go nowhere', () => {
  const two = [offer('6000'), offer('6050'), offer('6900', 'other_expense')];
  assert.deepEqual(
    accountsAsked(two, role('expense')).map(({ code }) => code),
    ['6000', '6050'],
  );
  assert.deepEqual(
    accountsAsked(
      [offer('6000', 'expense', true), offer('6050')],
      role('expense'),
    ),
    [],
  );
  assert.deepEqual(accountsAsked(two, role('revenue')), []);
  assert.equal(
    lineAccountAsked(two.slice(0, 2)),
    'Choose the account. This line can go to 6000 Name 6000, 6050 Name 6050.',
  );
  assert.equal(
    lineAccountsMissing(['line 2', 'line 4'], two.slice(0, 2)),
    'Line 2, line 4 say no account, and this company has more than one of the kind “Expense”: 6000 Name 6000, 6050 Name 6050. Choose one in “Account number” on each of them; until then it is not issued.',
  );
});

test('every refusal of the database has its words, and nothing else does', () => {
  const line = '0b6c8f0e-5a1d-4a53-9d0c-3f2a1b4c5d6e';
  const say = (why: string, code = '6050') =>
    lineAccountSentence(
      `openItemPost.lineAccount${why}: ${line} ${role('expense')} ${code}`,
      'line 3',
    );
  assert.match(say('Unknown')!, /^Line 3 says account 6050, and this company/u);
  assert.match(say('Retired')!, /switched off/u);
  assert.match(say('Kind')!, /not of the kind “Expense”/u);
  assert.match(say('Reserved')!, /another company/u);
  assert.ok(say('Unknown', '9'.repeat(500))!.length < 300);
  assert.match(
    lineAccountSentence('recognition.accountRetired: 6050 Rent')!,
    /account 6050 Rent, as its line said/u,
  );
  assert.match(
    lineAccountSentence('recognition.creditAccount: 4010 Hire')!,
    /go to account 4010 Hire/u,
  );
  assert.match(
    lineAccountSentence('recognition.creditAccounts: apart')!,
    /without naming this invoice.* Or void the invoice/u,
  );
  assert.match(
    lineAccountSentence('recognition.creditAccounts: again')!,
    /takes back\. Void the invoice and issue it again/u,
  );
  assert.equal(lineAccountSentence('ledger.accountInactive'), undefined);
});
