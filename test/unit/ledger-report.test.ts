import { capabilityEngineGrants } from '../../packages/postgres-provider/src/capability-operation-executor-factory.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  renderChoice,
  type ChoicePresentation,
} from '../../apps/web/src/control-semantics.js';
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
test('the books-start form preselects no home currency, so left untouched it sends none (ME-1a)', () => {
  const page = bookkeepingCompanyWorkspace('northstar.app', {
    title: { field: 'name', label: 'Name' },
    facts: [],
  }) as {
    actions: {
      inputs: {
        inputId: string;
        label: string;
        required: boolean;
        presentation?: ChoicePresentation;
      }[];
    }[];
  };
  const home = page.actions
    .flatMap((action) => action.inputs)
    .find((input) => input.label === 'Home currency');
  assert.ok(home?.presentation?.kind === 'choice');
  assert.equal(home.required, false);
  // As the Task renders it on first open: nothing submitted yet, so its
  // declared default (surface-composition choiceDefault).
  const select = renderChoice(
    home.presentation,
    '',
    home.presentation.defaultValue ?? '',
    {
      required: home.required,
      keepCurrent: false,
      label: home.label,
    },
  );
  assert.equal(
    [...select.matchAll(/<option value="([^"]*)"[^>]* selected>/gu)]
      .map((match) => match[1])
      .join(','),
    '',
    'the books-start form preselects a home currency: ' + select,
  );
});
