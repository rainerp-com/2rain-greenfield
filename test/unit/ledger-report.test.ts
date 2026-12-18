import { capabilityEngineGrants } from '../../packages/postgres-provider/src/capability-operation-executor-factory.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  renderChoice,
  type ChoicePresentation,
} from '../../apps/web/src/control-semantics.js';
import {
  choiceDefault,
  taskConditionsHold,
} from '../../apps/web/src/surface-composition.js';
import { bookkeepingCompanyWorkspace } from '../../packages/domain/src/bookkeeping/workspace.js';
import {
  formatJournalAmount,
  trialBalanceFigures,
} from '../../packages/postgres-provider/src/ledger-report-read-model.js';

test('stored exponents and wide integers survive display', () => {
  assert.equal(
    formatJournalAmount('9007199254740993123', 2),
    '90071992547409931.23',
  );
  assert.equal(formatJournalAmount('-1', 4), '-0.0001');
  assert.equal(formatJournalAmount('10500', 2), '105.00');
  assert.equal(formatJournalAmount('0', 0), '0');
});
test('a missing required amount withholds the balance and its footer', () => {
  const total = { currency_code: 'CAD', minor_unit: 2, dr: '0', cr: '0' };
  const account = {
    ...total,
    account_id: null,
    code: '',
    label: 'Prior years’ earnings',
    class: 'equity',
  };
  assert.ok(trialBalanceFigures([account], [total]));
  for (const missing of [undefined, null]) {
    assert.equal(
      trialBalanceFigures([{ ...account, dr: missing }], [total]),
      null,
      'withheld account amount became zero',
    );
    assert.equal(
      trialBalanceFigures([account], [{ ...total, cr: missing }]),
      null,
      'withheld total became zero',
    );
  }
});

test('a read permission reaches only its registered reader binding', () => {
  const held = [
    {
      permissionId: 'example.app:permission.read',
      resourceId: 'example.app:entity.owner',
      action: 'read',
    },
  ];
  const grant = {
    permissionId: 'example.engine:permission.facts',
    resourceId: 'example.engine:resource.facts',
    action: 'read',
  };
  const capabilityId = 'example.engine:capability.read';
  const q = {
    lifecycle: 'active',
    permission: { targetId: held[0]!.permissionId },
    readModel: {
      binding: 'example.engine:protocol.page_v1',
      capability: { targetId: capabilityId },
    },
  };
  const registrations = [
    { capabilityId, binding: q.readModel.binding, engineGrants: [grant] },
  ];
  const grants = (queries: (typeof q)[]) =>
    capabilityEngineGrants([], held, [], { queries, registrations });
  assert.deepEqual(grants([q, q]), [grant]);
  assert.deepEqual(
    grants([
      {
        ...q,
        readModel: { ...q.readModel, binding: 'example.engine:protocol.other' },
      },
    ]),
    [],
  );
  assert.deepEqual(grants([{ ...q, lifecycle: 'retired' }]), []);
  assert.deepEqual(
    grants([
      { ...q, permission: { targetId: 'example.app:permission.other' } },
    ]),
    [],
  );
});
test('the books-start form starts at the stored home currency, requires one, and is not offered once frozen (ME-1a)', () => {
  const metric = 'northstar.app:metric.bookkeeping_company_home_currency';
  const state = 'northstar.app:metric.bookkeeping_company_home_currency_state';
  const page = bookkeepingCompanyWorkspace('northstar.app', {
    title: { field: 'name', label: 'Name' },
    facts: [],
  }) as {
    fields: { label: string; field: string }[];
    actions: {
      label: string;
      conditions: {
        value: { source: string; field: string };
        operator: string;
        compare: unknown;
      }[];
      inputs: {
        inputId: string;
        label: string;
        orderKey: number;
        type: 'text';
        required: boolean;
        presentation?: ChoicePresentation & {
          defaultFrom?: { source: 'record'; field: string };
        };
      }[];
    }[];
  };
  const task = page.actions.find(
    (action) => action.label === 'Set books start',
  )!;
  const home = task.inputs.find((input) => input.label === 'Home currency');
  assert.ok(home?.presentation?.kind === 'choice');
  // ME-1a confirm2 ruling 1, one assertion per control.
  assert.ok(
    page.fields.some(
      (fact) => fact.label === 'Home currency' && fact.field === metric,
    ),
    'the company page does not show its stored home currency',
  );
  assert.equal(
    home.required,
    true,
    'the home currency is not required where none is stored',
  );
  // ME-1a confirm3 ruling 2: a reader without journal_read gets the state
  // `unavailable` (the read model), and the Task is withheld from them, as the
  // page judges it (surface-composition taskConditionsHold).
  const offeredAt = (homeCurrencyState: string) =>
    taskConditionsHold(
      task as never,
      {
        record: {
          recordId: 'company',
          revision: 1,
          values: { [metric]: 'USD', [state]: homeCurrencyState },
        },
      } as never,
    );
  assert.equal(
    offeredAt('open'),
    true,
    'the books-start Task is withheld while the home currency is open',
  );
  assert.equal(
    offeredAt('unavailable'),
    false,
    'the books-start Task is offered to a reader who cannot read the stored home currency',
  );
  assert.deepEqual(
    task.conditions
      .filter((c) => c.value.source === 'record' && c.value.field === state)
      .map((c) => [c.operator, c.compare]),
    [
      ['notEquals', 'frozen'],
      ['notEquals', 'unavailable'],
    ],
    'the books-start Task is offered after the company has an entry',
  );
  // As the Task renders it on first open (surface-composition choiceDefault).
  const opened = (stored: string | null) => {
    const select = renderChoice(
      home.presentation!,
      '',
      choiceDefault(
        home as never,
        {
          record: {
            recordId: 'company',
            revision: 1,
            values: {
              [metric]: stored,
              [state]: stored ? 'open' : 'required',
            },
          },
        } as never,
      ),
      { required: home.required, keepCurrent: false, label: home.label },
    );
    return {
      selected: [
        ...select.matchAll(/<option value="[^"]*"[^>]* selected>([^<]*)/gu),
      ]
        .map((match) => match[1])
        .join(','),
      notSet: select.includes('Not set'),
    };
  };
  assert.deepEqual(
    opened('USD'),
    { selected: 'USD', notSet: false },
    'the books-start form does not start at the stored home currency',
  );
  assert.deepEqual(
    opened(null),
    { selected: 'Choose home currency', notSet: false },
    'a company without a home currency is preselected one',
  );
});
