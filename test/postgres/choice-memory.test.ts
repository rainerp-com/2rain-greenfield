// postgres-suite: postgres-858 (estimate 90 s)
/**
 * CHOICE-MEMORY-1 on PostgreSQL: a field starts from what was chosen before
 * when other fields were the same. The third record proposes the choice of the
 * first two; after one correction the next follows the correction. Chosen,
 * checked and filled in are three things.
 *
 * Slips are made in this test; no code names them. All names are invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  CHECKED,
  CHOSEN,
  FILLED_UNCHECKED,
  LEFT_EMPTY,
  NOT_FILLED,
} from '../../packages/canonical-model/src/starting-value.js';
import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  type SuggestedStart,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  changeSet,
  entity,
  field,
  link,
  PEOPLE,
  relation,
} from '../helpers/link-start-fixture.js';
import { openLinkStartShop } from '../helpers/link-start-shop.js';

const SLIPS = 'custom_slips';
const ENTRIES = `${SLIPS}_lines`;
const N = 'northstar.app:';
const remember = (
  of: string,
  fieldId: string,
  same: readonly string[],
  more: object = {},
) => ({
  kind: 'declareStartingValue',
  entity: entity(of),
  fieldId,
  from: 'chosenBefore',
  same,
  ...more,
});
const REASON = field(`${SLIPS}_reason`);
const CUSTOMER = relation(`${SLIPS}_customer`);
const HELPER = relation(`${SLIPS}_helper`);

let shared: ReturnType<typeof openLinkStartShop> | undefined;
const shop = () =>
  (shared ??= openLinkStartShop('choice-memory', [
    changeSet([
      {
        kind: 'addRecordType',
        label: 'Slips',
        companyOwnership: 'entityOwned',
        fields: [
          { label: 'Name', type: 'text', required: true },
          { label: 'Reason', type: 'text' },
          { label: 'Place', type: 'text' },
          { label: 'Bay', type: 'choice', options: ['North', 'South'] },
          {
            label: 'Fee',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
          },
          { label: 'Remark', type: 'text' },
        ],
      },
      {
        kind: 'addField',
        entity: entity(PEOPLE),
        field: { label: 'Nickname', type: 'text' },
      },
      link(SLIPS, 'party', 'Customer'),
      link(SLIPS, PEOPLE, 'Helper'),
      {
        kind: 'addLineTable',
        entity: entity(SLIPS),
        label: 'Entries',
        fields: [
          { label: 'What', type: 'text' },
          { label: 'Code', type: 'text' },
        ],
      },
    ]),
    changeSet([
      remember(PEOPLE, field(`${PEOPLE}_nickname`), [field(`${PEOPLE}_name`)]),
      remember(SLIPS, REASON, [CUSTOMER]),
      remember(SLIPS, field(`${SLIPS}_bay`), [
        CUSTOMER,
        field(`${SLIPS}_place`),
      ]),
      remember(SLIPS, field(`${SLIPS}_fee`), [field(`${SLIPS}_place`)]),
      remember(SLIPS, HELPER, [CUSTOMER]),
      remember(
        ENTRIES,
        field(`${ENTRIES}_code`),
        [`${relation(`${ENTRIES}_parent`)} ${CUSTOMER}`],
        { suggest: 'yes' },
      ),
    ]),
  ]));

type Shop = Awaited<ReturnType<typeof openLinkStartShop>>;
const told = async (s: Shop, id: string, local = 'reason', at = {}) => {
  const { values } = await s.read(SLIPS, id, at);
  return [
    values[field(`${SLIPS}_${local}`)] ?? null,
    values[field(`${SLIPS}_${local}_comes_from`)] ?? null,
  ];
};
/** What the form of a new slip shows before it is saved. */
const form = (
  s: Shop,
  customer: string,
  values: Record<string, unknown> = {},
  { company = COMPANY }: { company?: string } = {},
): Promise<readonly SuggestedStart[]> =>
  s.w.run(s.w.ana.actor, (view) =>
    s.w.world.runtime.operationGateway.suggestStarts(
      view,
      `${N}operation.${SLIPS}_create`,
      { relations: { [CUSTOMER]: customer }, values },
      company,
    ),
  );
const reasonOf = (found: readonly SuggestedStart[]) =>
  found.find(({ fieldId }) => fieldId === REASON);
/** By somebody who is no person at the keyboard. */
const byAssistant = (s: Shop, customer: string, values: object) =>
  s.w.run(s.w.ana.actor, async (view) => {
    const { operationMediation, operationGateway } = s.w.world.runtime;
    const recordId = randomUUID();
    const done = await operationGateway.invoke(
      view,
      {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId: `${N}operation.${SLIPS}_create`,
        input: {
          recordId,
          legalEntityId: COMPANY,
          values: { [field(`${SLIPS}_name`)]: 'By the assistant', ...values },
          relations: { [CUSTOMER]: customer },
        } as never,
        idempotencyKey: randomUUID(),
        confirmationGrant: null,
      },
      operationMediation.issueInvocation(view, 'AGENT', COMPANY),
    );
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return recordId;
  });

test('the third proposes the choice of the first two, and one correction is followed', async () => {
  const s = await shop();
  const customer = await s.customer();
  assert.equal(reasonOf(await form(s, customer)), undefined);
  for (const at of [1, 2]) {
    const id = await s.create(
      SLIPS,
      { reason: 'Repair', remark: String(at) },
      { customer },
    );
    assert.deepEqual(
      await told(s, id),
      // The second typed what would have been proposed.
      ['Repair', at === 1 ? CHOSEN : CHECKED],
    );
  }
  const proposed = reasonOf(await form(s, customer))!;
  assert.equal(proposed.value, 'Repair');
  assert.equal(proposed.told?.times, 2);
  assert.equal(proposed.told.by, 'Ana Ruiz');
  assert.match(String(proposed.told.last), /^\d{4}-\d\d-\d\d$/u);
  // A button, a step, a file: filled in, and marked in words that tell nothing.
  const third = await s.create(SLIPS, {}, { customer });
  assert.deepEqual(await told(s, third), ['Repair', FILLED_UNCHECKED]);
  assert.equal(reasonOf(await form(s, customer))?.told?.times, 2);
  // One correction, on a new record or on an old one.
  await s.create(SLIPS, { reason: 'Service' }, { customer });
  const next = reasonOf(await form(s, customer))!;
  assert.deepEqual([next.value, next.told?.times], ['Service', 1]);
  await s.edit(SLIPS, third, { reason: 'Warranty' });
  assert.equal(reasonOf(await form(s, customer))?.value, 'Warranty');
  // An edit of a remark is no choice.
  await s.edit(SLIPS, third, { remark: 'Later' });
  assert.deepEqual(await told(s, third), ['Warranty', CHOSEN]);
  // Another customer has another habit.
  assert.equal(reasonOf(await form(s, await s.customer())), undefined);
});

test('what was saved as proposed is checked: it counts, and is never the newest', async () => {
  const s = await shop();
  const customer = await s.customer();
  const first = await s.create(SLIPS, { reason: 'Old' }, { customer });
  await s.create(SLIPS, { reason: 'Old' }, { customer });
  const filled = await s.create(SLIPS, {}, { customer });
  assert.equal(reasonOf(await form(s, customer))?.told?.times, 2);
  // Saved again by a person with it in front of them: a yes.
  await s.edit(SLIPS, filled, { reason: 'Old' });
  assert.deepEqual(await told(s, filled), ['Old', CHECKED]);
  assert.equal(reasonOf(await form(s, customer))?.told?.times, 3);
  await s.create(SLIPS, { reason: 'New' }, { customer });
  // Saying yes to an old one afterwards does not bring it back.
  const late = await s.create(SLIPS, {}, { customer });
  assert.deepEqual(await told(s, late), ['New', FILLED_UNCHECKED]);
  await s.w.admin.query(
    `UPDATE north_star_module."${s.tableOf(SLIPS)}" SET archived_at = NULL WHERE record_id = $1`,
    [first],
  );
  assert.equal(reasonOf(await form(s, customer))?.value, 'New');
});

test('what the assistant writes never wins over a correction by a person', async () => {
  const s = await shop();
  const customer = await s.customer();
  await s.create(SLIPS, { reason: 'Guess' }, { customer });
  await s.create(SLIPS, { reason: 'Corrected' }, { customer });
  const made = await byAssistant(s, customer, { [REASON]: 'Guess' });
  const [value] = await told(s, made);
  assert.equal(value, 'Guess');
  const proposed = reasonOf(await form(s, customer))!;
  assert.deepEqual([proposed.value, proposed.told?.times], ['Corrected', 1]);
  // Left blank by the assistant, it gets the correction and is not counted.
  const blank = await byAssistant(s, customer, {});
  assert.deepEqual(await told(s, blank), ['Corrected', FILLED_UNCHECKED]);
  assert.equal(reasonOf(await form(s, customer))?.told?.times, 1);
});

test('an empty field is not the same, a text is whatever its capitals, an amount is remembered', async () => {
  const s = await shop();
  const customer = await s.customer();
  const bay = (label: string) =>
    `${N}option.${SLIPS}_bay_${label.toLowerCase()}`;
  await s.create(
    SLIPS,
    { place: 'Yard  Two', bay: bay('south'), fee: '12.5' },
    { customer },
  );
  const same = await form(s, customer, {
    [field(`${SLIPS}_place`)]: ' yard two ',
  });
  const of = (local: string) =>
    same.find(({ fieldId }) => fieldId === field(`${SLIPS}_${local}`))?.value;
  assert.equal(of('bay'), bay('south'));
  assert.equal(Number(of('fee')), 12.5);
  const without = await form(s, customer);
  assert.ok(
    without.every(({ fieldId }) => !/_bay$|_fee$/u.test(fieldId)),
    'an empty place was taken for the same',
  );
  // Left empty on purpose stays empty.
  const none = await s.create(
    SLIPS,
    { place: 'yard two' },
    { customer },
    { leftEmpty: [field(`${SLIPS}_fee`)] },
  );
  assert.deepEqual(await told(s, none, 'fee'), [null, LEFT_EMPTY]);
});

test('an archived record does not count, and an archived choice is passed over', async () => {
  const s = await shop();
  const customer = await s.customer();
  const [kim, lee] = [await s.person('Kim'), await s.person('Lee')];
  await s.create(SLIPS, { reason: 'First' }, { customer, helper: kim });
  const second = await s.create(
    SLIPS,
    { reason: 'Second' },
    { customer, helper: lee },
  );
  const helper = async () =>
    (await form(s, customer)).find(({ fieldId }) => fieldId === HELPER)?.value;
  assert.equal(await helper(), lee);
  await s.archived(PEOPLE, lee);
  assert.equal(await helper(), kim);
  await s.archived(SLIPS, second);
  assert.equal(reasonOf(await form(s, customer))?.value, 'First');
});

test('a second company sees and gets nothing', async () => {
  const s = await shop();
  const customer = await s.customer();
  await s.create(SLIPS, { reason: 'Ours' }, { customer });
  const { companyB } = s.w;
  assert.equal(
    reasonOf(await form(s, customer, {}, { company: companyB })),
    undefined,
  );
  const theirs = await s.create(SLIPS, {}, { customer }, { company: companyB });
  assert.deepEqual(await told(s, theirs, 'reason', { company: companyB }), [
    null,
    NOT_FILLED,
  ]);
  await s.create(
    SLIPS,
    { reason: 'Theirs' },
    { customer },
    { company: companyB },
  );
  assert.equal(reasonOf(await form(s, customer))?.value, 'Ours');
  // The same choice in both: neither is told how often the other made it.
  await s.create(
    SLIPS,
    { reason: 'Ours' },
    { customer },
    { company: companyB },
  );
  for (const company of [COMPANY, companyB]) {
    const found = reasonOf(await form(s, customer, {}, { company }));
    assert.deepEqual(
      [found?.value, found?.told?.times],
      ['Ours', 1],
      'counted over companies',
    );
  }
});

test('a type every company shares has one memory, asked in either company', async () => {
  const s = await shop();
  const add = (nickname?: string) =>
    s.create(PEOPLE, { name: 'Pine', ...(nickname && { nickname }) });
  await add('Soft');
  await add('Hard');
  const NICKNAME = field(`${PEOPLE}_nickname`);
  for (const company of [COMPANY, s.w.companyB]) {
    const [one] = await s.w.run(s.w.ana.actor, (view) =>
      s.w.world.runtime.operationGateway.proposeChoices(view, {
        entityId: entity(PEOPLE),
        fieldId: NICKNAME,
        company,
        same: [{ [field(`${PEOPLE}_name`)]: 'pine' }],
      }),
    );
    assert.deepEqual([one?.value, one?.times], ['Hard', 1]);
    assert.match(String(one?.last), /^\d{4}-\d\d-\d\d$/u);
  }
  const id = await add();
  assert.equal((await s.read(PEOPLE, id)).values[NICKNAME], 'Hard');
});

test('a line goes by the record it stands on, saved or still typed, and is only suggested', async () => {
  const s = await shop();
  const customer = await s.customer();
  const code = field(`${ENTRIES}_code`);
  const slip = async () => s.create(SLIPS, { reason: 'Any' }, { customer });
  await s.create(
    ENTRIES,
    { line_number: '1', code: '6050' },
    { parent: await slip() },
  );
  const parent = await slip();
  const line = await s.create(ENTRIES, { line_number: '1' }, { parent });
  const { values } = await s.read(ENTRIES, line);
  assert.equal(values[code] ?? null, null, 'filled in without a person');
  const ask = (typed: object) =>
    s.w.run(s.w.ana.actor, (view) =>
      s.w.world.runtime.operationGateway.suggestStarts(
        view,
        `${N}operation.${ENTRIES}_create`,
        { relations: {}, ...typed },
        COMPANY,
      ),
    );
  const saved = await ask({
    relations: { [relation(`${ENTRIES}_parent`)]: parent },
  });
  const above = await ask({ above: { [CUSTOMER]: customer } });
  assert.deepEqual(
    [saved, above].map((found) => found.map(({ value }) => value)),
    [['6050'], ['6050']],
  );
  // The one function other engines ask, with values and no record.
  const proposed = await s.w.run(s.w.ana.actor, (view) =>
    s.w.world.runtime.operationGateway.proposeChoices(view, {
      entityId: entity(ENTRIES),
      fieldId: code,
      company: COMPANY,
      same: [{ [CUSTOMER]: customer }, { [CUSTOMER]: randomUUID() }, {}],
    }),
  );
  assert.deepEqual(
    proposed.map((one) => one && [one.value, one.times, one.onlySuggested]),
    [['6050', 1, true], null, null],
  );
});
